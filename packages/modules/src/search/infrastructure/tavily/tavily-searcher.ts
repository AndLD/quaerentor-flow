import { ServiceKeysExhausted } from '@quaerentor/kernel'
import { API_KEY_STATE, type ApiKeyState } from '@quaerentor/contracts'
import type { KeyFinding } from '../../../accounts/index.js'
import { SearchFailed } from '../../application/search-failed.js'
import type { ItemSearcher } from '../../application/item-searcher.js'
import type { FoundItems } from '@quaerentor/kernel'
import type { SearchLanguage } from '../../domain/source-settings.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { DataRequestFailed, DataRequestRefused } from '../../application/guarded-fetcher.js'
import type { OutsideTally } from '../../application/outside-tally.js'
import { DATA_REQUEST_REFUSAL } from '../../domain/data-request.js'
import { candidatesInWindow, tavilySearchResponseSchema } from './tavily-results.js'
import type { OutsideInit } from './tavily-door-send.js'

const MAX_RESULTS = 20
const REQUEST_TIMEOUT_MS = 30_000
const DAY_MS = 24 * 60 * 60 * 1000

export interface TavilySearcherOptions {
  readonly apiKey: string
  /** The address of the Tavily API, with no trailing slash. */
  readonly apiUrl: string
  /** The owner's outlets, sent as `include_domains`; none, with no active outlet, sends no domains and searches every outlet (issue I-9). */
  readonly domains?: readonly string[]
  /** The owner's outlets with the active outlets the runs found (task 8.5), read once a run; without it, the owner's alone. */
  readonly outlets?: { domains(owner: readonly string[]): Promise<string[]> }
  /** The language of the results, sent as `language` and, when strict, `filter_by_language`; none sends neither. */
  readonly language?: SearchLanguage
  readonly requestTimeoutMs?: number
  /** Told what a request finds of the key: that it works, that Tavily refuses it, or that its quota is used up. */
  readonly keyFound?: KeyFinding
  /**
   * Sends a request: through the door of the outside reads, which holds its turn, its tries and its counts (28.3), with the user's key in its header, or with a
   * key of the service in place of `apiKey` (a test run, record 0013).
   */
  readonly fetch: (url: string, init: OutsideInit) => Promise<Response>
  /** What this run's requests have cost at the door so far: the run's source reads it (28.2). */
  readonly tally?: OutsideTally
}

/** Tavily's answers to a request past the limit of the key, of the plan or of the pay-as-you-go. */
const LIMIT_STATUSES = [432, 433]
const TOO_MANY_REQUESTS = 429
const REFUSED_STATUS = 401

/** What an answer says of the key; a limit of requests or a failure of Tavily says nothing of it. */
function keyStateOf({ ok, status }: Response): ApiKeyState | undefined {
  if (ok) return API_KEY_STATE.Valid
  if (status === REFUSED_STATUS) return API_KEY_STATE.Invalid
  return LIMIT_STATUSES.includes(status) ? API_KEY_STATE.QuotaUsedUp : undefined
}

const day = (date: Date): string => date.toISOString().slice(0, 10)

/**
 * The search through Tavily (design record 0001): `POST /search` in the news topic, basic depth, the window as days, the owner's outlets
 * and language when set (issue I-9), then the window applied to the publication times and the section pages dropped. One request goes out for a search: its tries
 * are the door's (28.3), by the one rule of every source, counted for each key; a key that is out (401, 432, 433) is told and not tried again. Any failure is a `SearchFailed`.
 */
export class TavilySearcher implements ItemSearcher {
  private readonly requestTimeoutMs: number
  private run: { readonly key: string; readonly domains: Promise<readonly string[]> } | undefined

  constructor(private readonly options: TavilySearcherOptions) {
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  }

  get tally(): OutsideTally | undefined {
    return this.options.tally
  }

  async search(query: string, window: TimeWindow): Promise<FoundItems[]> {
    const domains = await this.domainsOf(window)
    const body = JSON.stringify({
      query,
      topic: 'news',
      search_depth: 'basic',
      max_results: MAX_RESULTS,
      start_date: day(window.from),
      // Whether the end date is inclusive is not documented: ask for one day more, the window filter cuts it
      end_date: day(new Date(window.to.getTime() + DAY_MS)),
      include_answer: false,
      include_raw_content: false,
      ...this.narrowing(domains)
    })
    const payload = await this.post(body)
    const parsed = tavilySearchResponseSchema.safeParse(payload)
    if (!parsed.success) {
      throw new SearchFailed('Tavily answered in an unexpected shape', parsed.error)
    }
    return candidatesInWindow(parsed.data.results, window)
  }

  /** The outlets of a run: the owner's, with the active outlets when they are wired, read once for a window. */
  private domainsOf(window: TimeWindow): Promise<readonly string[]> {
    const { domains = [], outlets } = this.options
    if (outlets === undefined) {
      return Promise.resolve(domains)
    }
    const key = `${window.from.toISOString()}/${window.to.toISOString()}`
    if (this.run?.key !== key) {
      this.run = { key, domains: outlets.domains(domains) }
    }
    return this.run.domains
  }

  /**
   * The outlets and the language, only those that are set. The outlets are preferred, not the only ones searched (task 8.5), so the search
   * keeps finding outlets that are not listed yet.
   */
  private narrowing(domains: readonly string[]): Record<string, unknown> {
    const { language } = this.options
    return {
      ...(domains.length > 0 && { include_domains: domains, include_domains_mode: 'prefer' }),
      ...(language !== undefined && { language: language.code }),
      ...(language?.strict === true && { filter_by_language: true })
    }
  }

  private async post(body: string): Promise<unknown> {
    let response: Response
    try {
      response = await this.options.fetch(`${this.options.apiUrl}/search`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.options.apiKey}` },
        body,
        outside: {
          timeoutMs: this.requestTimeoutMs,
          ...(this.options.tally !== undefined && { tally: this.options.tally })
        }
      })
    } catch (error) {
      if (error instanceof ServiceKeysExhausted) throw new SearchFailed(error.message, error)
      if (error instanceof DataRequestRefused && error.refusal === DATA_REQUEST_REFUSAL.Timeout) {
        throw new SearchFailed('Tavily did not answer in time', error)
      }
      if (error instanceof DataRequestFailed || error instanceof DataRequestRefused) {
        throw new SearchFailed(`Tavily could not be reached: ${error.message}`, error)
      }
      throw new SearchFailed('Tavily could not be reached', error)
    }
    const state = keyStateOf(response)
    if (state !== undefined) await this.options.keyFound?.(state)
    if (response.status === TOO_MANY_REQUESTS) {
      throw new SearchFailed('Tavily limited the rate of requests')
    }
    if (!response.ok) {
      throw new SearchFailed(`Tavily answered with status ${String(response.status)}`)
    }
    try {
      return await response.json()
    } catch (error) {
      throw new SearchFailed('Tavily answered with a body that is not JSON', error)
    }
  }
}
