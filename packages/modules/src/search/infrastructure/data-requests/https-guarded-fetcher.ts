import { type LookupAddress, promises as dns } from 'node:dns'
import { type IncomingMessage, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import type { LookupFunction } from 'node:net'
import { isIP } from 'node:net'
import { DATA_REQUEST_LIMITS, DATA_REQUEST_REFUSAL, hostOf, isForbiddenAddress } from '../../domain/data-request.js'
import { retryAfterOf } from '../../domain/outside-limit.js'
import {
  type DataRequestAnswer,
  DataRequestFailed,
  DataRequestRefused,
  type DataRequestStep,
  type GuardedFetcher
} from '../../application/guarded-fetcher.js'

/** Resolves a name to its addresses. */
export type Resolve = (host: string) => Promise<readonly LookupAddress[]>

/**
 * What the tests change: the resolver, the guard of addresses (to reach their local server) and the authority of its certificate. A process
 * whose operator gave a provider's address over plain HTTP, a stub's on its machine, also allows that protocol; a user's request never does.
 */
export interface HttpsGuardedFetcherOptions {
  readonly resolve?: Resolve
  readonly isForbidden?: (address: string) => boolean
  readonly ca?: string
  readonly plainHttp?: boolean
}

const ACCEPT = 'application/json, text/html;q=0.9, */*;q=0.8'
const REDIRECT_STATUS = /^3\d\d$/

const resolveAll: Resolve = (host) => dns.lookup(host, { all: true, order: 'verbatim' })

/**
 * The adapter of `GuardedFetcher` on Node.js's `https`: the name is resolved by its own lookup, and every address of the answer must pass
 * the guard, so the connection goes only to an address that was checked (an answer of the DNS that changes between a check and the
 * connection cannot pass). No connection is reused, so each step resolves its name again. The answer is read up to the step's limit.
 */
export class HttpsGuardedFetcher implements GuardedFetcher {
  private readonly resolve: Resolve
  private readonly isForbidden: (address: string) => boolean

  constructor(private readonly options: HttpsGuardedFetcherOptions = {}) {
    this.resolve = options.resolve ?? resolveAll
    this.isForbidden = options.isForbidden ?? isForbiddenAddress
  }

  send(step: DataRequestStep): Promise<DataRequestAnswer> {
    const host = hostOf(step.url)
    if (isIP(host) !== 0 && this.isForbidden(host)) {
      return Promise.reject(new DataRequestRefused(DATA_REQUEST_REFUSAL.ForbiddenAddress, host))
    }
    return new Promise<DataRequestAnswer>((resolve, reject) => {
      const fail = (error: unknown): void => {
        reject(this.failureOf(error, step, host))
      }
      // A header Node refuses throws as the request is made: a failed request, not a fault of the service
      try {
        this.open(step, host, resolve, fail)
      } catch (error) {
        fail(error)
      }
    })
  }

  private open(
    step: DataRequestStep,
    host: string,
    resolve: (answer: DataRequestAnswer) => void,
    fail: (error: unknown) => void
  ): void {
    const send = this.options.plainHttp === true && step.url.protocol === 'http:' ? httpRequest : httpsRequest
    const outgoing = send(step.url, {
      method: step.method,
      headers: {
        ...step.headers,
        accept: ACCEPT,
        ...(step.body !== undefined && { 'content-type': 'application/json' })
      },
      agent: false,
      signal: step.signal,
      lookup: this.lookup(host),
      ...(this.options.ca !== undefined && { ca: this.options.ca })
    })
    outgoing.on('error', fail)
    outgoing.on('response', (incoming) => {
      const limit = step.maxAnswerBytes ?? DATA_REQUEST_LIMITS.maxAnswerBytes
      this.read(incoming, { host, limit }, outgoing.destroy.bind(outgoing)).then(resolve, fail)
    })
    outgoing.end(step.body)
  }

  /** The lookup of the connection: the addresses of the name, refused when any of them is forbidden. */
  private lookup(host: string): LookupFunction {
    return (hostname, options, callback) => {
      this.resolve(hostname).then(
        (addresses) => {
          if (addresses.length === 0) {
            callback(new DataRequestFailed(`${host} has no address`), '', 0)
          } else if (addresses.some(({ address }) => this.isForbidden(address))) {
            callback(new DataRequestRefused(DATA_REQUEST_REFUSAL.ForbiddenAddress, host), '', 0)
          } else if (options.all === true) {
            callback(null, [...addresses])
          } else {
            const [first] = addresses as [LookupAddress]
            callback(null, first.address, first.family)
          }
        },
        (error: unknown) => {
          callback(error as NodeJS.ErrnoException, '', 0)
        }
      )
    }
  }

  /** The status, the redirect and the body of an answer, the body read only up to the limit. */
  private async read(
    incoming: IncomingMessage,
    { host, limit }: { readonly host: string; readonly limit: number },
    destroy: () => void
  ): Promise<DataRequestAnswer> {
    const status = incoming.statusCode ?? 0
    const contentType = incoming.headers['content-type'] ?? ''
    const { location } = incoming.headers
    const retryAfterMs = retryAfterOf(incoming.headers['retry-after'], new Date())
    const named = retryAfterMs === undefined ? {} : { retryAfterMs }
    if (REDIRECT_STATUS.test(String(status)) && location !== undefined) {
      incoming.resume()
      return { status, location, contentType, body: '', ...named }
    }
    const declared = Number(incoming.headers['content-length'] ?? 0)
    const tooLarge = (): DataRequestRefused => {
      destroy()
      return new DataRequestRefused(DATA_REQUEST_REFUSAL.TooLarge, host)
    }
    if (declared > limit) throw tooLarge()
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of incoming as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > limit) throw tooLarge()
      chunks.push(chunk)
    }
    return { status, contentType, body: Buffer.concat(chunks).toString('utf8'), ...named }
  }

  private failureOf(error: unknown, step: DataRequestStep, host: string): Error {
    if (error instanceof DataRequestRefused || error instanceof DataRequestFailed) return error
    if (step.signal.aborted) return new DataRequestRefused(DATA_REQUEST_REFUSAL.Timeout, host)
    return new DataRequestFailed(`${host}: ${error instanceof Error ? error.message : String(error)}`)
  }
}
