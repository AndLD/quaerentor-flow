import { DATA_REQUEST_PROBLEM_KIND, DATA_REQUEST_REASON, type DataRequestReason } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import type { DataRequestCall, DataRequestRecorder } from './data-request-ledger.js'
import {
  DATA_REQUEST_LIMITS,
  DATA_REQUEST_REFUSAL,
  type DataRequestRefusal,
  domainsOf,
  hostOf,
  HTTPS_PROTOCOL
} from '../domain/data-request.js'
import {
  type BlockedDomains,
  type DataRequestAnswer,
  DataRequestFailed,
  DataRequestRefused,
  type GuardedFetcher,
  type PageReader
} from './guarded-fetcher.js'

/** A user's data request, its variables already replaced: the whole address with its query, the headers with the user's keys opened. */
export interface DataRequestSpec {
  readonly method: 'GET' | 'POST'
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
  /** The JSON body of a POST. */
  readonly body?: Readonly<Record<string, unknown>>
  /** The address is a feed's, which may be longer than a data request's answer (I-49). Only the service's own reads of feeds say so. */
  readonly feed?: boolean
  /**
   * The values of the keys that the request carries: a redirect to another origin that holds one in its address is refused, so that an address of an allowed
   * origin that forwards its query cannot take a key elsewhere (22.2).
   */
  readonly keys?: readonly string[]
  /**
   * The request is the service's own (a page of the library, a search of a source), not a user's: the ledger does not count it, its address holds no
   * user's key, and a POST of it (a search) is read-only and tried again by the door as a GET is (28.3).
   */
  readonly own?: boolean
  /** How long the whole request may take, in milliseconds; a data request's own limit when not given. Only the service's own requests set it. */
  readonly timeoutMs?: number
}

/** Whether an address holds a key, as it is, percent-encoded or decoded. */
function holdsKey(address: string, keys: readonly string[]): boolean {
  let decoded = address
  try {
    decoded = decodeURIComponent(address)
  } catch {
    // An address that does not decode is checked as it is
  }
  return keys.some((key) =>
    [address, decoded].some((text) => text.includes(key) || text.includes(encodeURIComponent(key)))
  )
}

/**
 * A provider's address that the operator gave over plain HTTP, a stub on this machine (a test's, or a local run's): the service's own requests to exactly
 * this origin go to its fetcher with no guard of address, as the check of the users' keys does. A user's request never does (28.3).
 */
export interface OperatorStub {
  readonly origin: string
  readonly fetcher: GuardedFetcher
}

/** The token of `DataRequests` among the providers. */
export const DATA_REQUESTS = Symbol('DataRequests')

const REDIRECTS = new Set([301, 302, 303, 307, 308])
/** The redirects after which a POST goes on as a GET without its body, as the browsers do. */
const TO_GET = new Set([301, 302, 303])

/**
 * The users' data requests under their guards (product: data requests; record 0002 puts them in the search module): HTTPS only, the domain
 * not on the block list, the address checked after the DNS and after each redirect (by the `GuardedFetcher`), 10 seconds for the whole
 * request and 1 MB of its answer (10 MB of a feed's). A redirect to another origin drops the headers and the body, so a user's key goes only where the user sent it. A request a guard
 * stops is logged for the admins and throws `DataRequestRefused`; one with no usable answer throws `DataRequestFailed`.
 */
export class DataRequests {
  constructor(
    private readonly fetcher: GuardedFetcher,
    private readonly blocked: BlockedDomains,
    private readonly pages: PageReader,
    private readonly log: Logger,
    private readonly ledger: DataRequestRecorder,
    private readonly stub?: OperatorStub
  ) {}

  async fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> {
    const called = URL.parse(spec.url)
    const host = called === null ? undefined : hostOf(called)
    let answer: DataRequestAnswer
    try {
      answer = await this.follow(spec)
    } catch (error) {
      if (error instanceof DataRequestRefused) {
        this.log.warn({ host: error.host, refusal: error.refusal }, 'a guard stopped a data request')
        await this.count(spec, error.host === '' && host !== undefined ? host : error.host, {
          kind: DATA_REQUEST_PROBLEM_KIND.Refused,
          reason: refusalReasons[error.refusal]
        })
      } else if (host !== undefined) {
        await this.count(spec, host, failureOf(error))
      }
      throw error
    }
    if (host !== undefined) await this.count(spec, host)
    return answer
  }

  /** Counts the call in the ledger of the users' requests; the service's own reads of feeds and pages are not the users' (I-49). */
  private async count(spec: DataRequestSpec, host: string, problem?: DataRequestCall['problem']): Promise<void> {
    if (spec.feed === true || spec.own === true) return
    await this.ledger.record(problem === undefined ? { host } : { host, problem })
  }

  /** The text of the first element of a page that `selector` matches, or nothing. */
  textAt(html: string, selector: string): string | undefined {
    return this.pages.textAt(html, selector)
  }

  private async follow(spec: DataRequestSpec): Promise<DataRequestAnswer> {
    const signal = AbortSignal.timeout(spec.timeoutMs ?? DATA_REQUEST_LIMITS.timeoutMs)
    let url = parsed(spec.url)
    let method = spec.method
    let headers = spec.headers
    let body = spec.body === undefined ? undefined : JSON.stringify(spec.body)
    for (let redirects = 0; ; redirects += 1) {
      // The operator's own stub is the one address that is let past the guards, for the service's own request
      const local = spec.own === true && this.stub !== undefined && url.origin === this.stub.origin
      if (!local) await this.guard(url)
      const answer = await (local && this.stub !== undefined ? this.stub.fetcher : this.fetcher).send({
        method,
        url,
        headers,
        ...(body !== undefined && { body }),
        signal,
        maxAnswerBytes: spec.feed === true ? DATA_REQUEST_LIMITS.maxFeedBytes : DATA_REQUEST_LIMITS.maxAnswerBytes
      })
      if (!REDIRECTS.has(answer.status) || answer.location === undefined) {
        if (answer.status < 200 || answer.status > 299) {
          throw new DataRequestFailed(
            `${hostOf(url)} answered ${String(answer.status)}`,
            answer.status,
            answer.retryAfterMs
          )
        }
        return answer
      }
      if (redirects === DATA_REQUEST_LIMITS.maxRedirects) {
        throw new DataRequestRefused(DATA_REQUEST_REFUSAL.TooManyRedirects, hostOf(url))
      }
      const next = parsed(answer.location, url)
      if (next.origin !== url.origin) {
        if (spec.keys !== undefined && holdsKey(next.href, spec.keys)) {
          throw new DataRequestRefused(DATA_REQUEST_REFUSAL.ForbiddenAddress, hostOf(url))
        }
        // Neither the headers nor the body goes where the user did not send them: either may hold a key (I-196)
        headers = {}
        body = undefined
      }
      if (TO_GET.has(answer.status) && method === 'POST') {
        method = 'GET'
        body = undefined
      }
      url = next
    }
  }

  /** The guards that need no connection: the scheme and the block list. */
  private async guard(url: URL): Promise<void> {
    const host = hostOf(url)
    if (url.protocol !== HTTPS_PROTOCOL) throw new DataRequestRefused(DATA_REQUEST_REFUSAL.NotHttps, host)
    if (await this.blocked.anyBlocked(domainsOf(host))) {
      throw new DataRequestRefused(DATA_REQUEST_REFUSAL.BlockedDomain, host)
    }
  }
}

/** The reason that the ledger gives of each refusal of a guard. */
const refusalReasons: Record<DataRequestRefusal, DataRequestReason> = {
  [DATA_REQUEST_REFUSAL.NotHttps]: DATA_REQUEST_REASON.NotHttps,
  [DATA_REQUEST_REFUSAL.ForbiddenAddress]: DATA_REQUEST_REASON.ForbiddenAddress,
  [DATA_REQUEST_REFUSAL.BlockedDomain]: DATA_REQUEST_REASON.BlockedDomain,
  [DATA_REQUEST_REFUSAL.Timeout]: DATA_REQUEST_REASON.Timeout,
  [DATA_REQUEST_REFUSAL.TooLarge]: DATA_REQUEST_REASON.TooLarge,
  [DATA_REQUEST_REFUSAL.TooManyRedirects]: DATA_REQUEST_REASON.TooManyRedirects
}

/** What went wrong with a call that no guard stopped: a status that is not a success, or no usable answer at all. */
function failureOf(error: unknown): NonNullable<DataRequestCall['problem']> {
  if (error instanceof DataRequestFailed && error.status !== undefined) {
    return { kind: DATA_REQUEST_PROBLEM_KIND.Failed, reason: DATA_REQUEST_REASON.Status, status: error.status }
  }
  return { kind: DATA_REQUEST_PROBLEM_KIND.Failed, reason: DATA_REQUEST_REASON.NoAnswer }
}

/** An address, relative to `base` when it is a redirect's. */
function parsed(address: string, base?: URL): URL {
  const url = URL.parse(address, base?.href)
  if (url === null) throw new DataRequestFailed('the address cannot be read')
  return url
}
