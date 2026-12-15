import { SearchFailed } from '../../application/search-failed.js'
import type { NewsSearcher } from '../../application/news-searcher.js'
import type { FoundNews } from '@quaerentor/kernel'
import type { GoogleNewsEdition } from '../../domain/news-source.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { wait } from '../../../http/index.js'
import { NotAFeed, rssItemsOf } from '../rss/rss-feed.js'
import { googleNewsOf } from './google-news-items.js'

const REQUEST_TIMEOUT_MS = 30_000
const DAY_MS = 24 * 60 * 60 * 1000

export interface GoogleNewsSearcherOptions {
  /** The address of the feed's search, with no query. */
  readonly url: string
  readonly edition: GoogleNewsEdition
  /** The shortest time between two requests, in milliseconds: an unofficial feed is asked gently. */
  readonly requestSpacingMs: number
  /** Waits before a request that comes too soon after the last one; a test passes a fake. */
  readonly sleep?: (ms: number) => Promise<void>
  /** The time now, in milliseconds; a test passes a fake. */
  readonly now?: () => number
  readonly requestTimeoutMs?: number
}

/** The age of the news a query asks for (`when:`): the whole days that hold the window, at least one. */
export function ageOf(window: TimeWindow): string {
  const days = Math.max(1, Math.ceil((window.to.getTime() - window.from.getTime()) / DAY_MS))
  return `when:${String(days)}d`
}

/**
 * The news search through Google News' RSS feed (task 8.2): `GET <url>?q=<query> when:<days>d&hl&gl&ceid` of the owner's edition, then the
 * window applied to the publication times. One request a query and none retried, at least `requestSpacingMs` apart: a failure, or an
 * answer that is not a feed, is a `SearchFailed`, which makes the source fail for the run (8.1) and never the run.
 */
export class GoogleNewsSearcher implements NewsSearcher {
  private readonly sleep: (ms: number) => Promise<void>
  private readonly now: () => number
  private readonly requestTimeoutMs: number
  private lastRequestAt: number | undefined

  constructor(private readonly options: GoogleNewsSearcherOptions) {
    this.sleep = options.sleep ?? wait
    this.now = options.now ?? Date.now
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  }

  async search(query: string, window: TimeWindow): Promise<FoundNews[]> {
    const { hl, gl, ceid } = this.options.edition
    const address = new URL(this.options.url)
    address.search = new URLSearchParams({ q: `${query} ${ageOf(window)}`, hl, gl, ceid }).toString()
    const feed = await this.get(address.toString())
    try {
      return googleNewsOf(rssItemsOf(feed), window)
    } catch (error) {
      if (error instanceof NotAFeed) {
        throw new SearchFailed(`Google News answered with a text that is ${error.message}`, error)
      }
      throw error
    }
  }

  private async get(address: string): Promise<string> {
    await this.keepSpacing()
    let response: Response
    try {
      response = await fetch(address, {
        headers: { accept: 'application/rss+xml, application/xml' },
        signal: AbortSignal.timeout(this.requestTimeoutMs)
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new SearchFailed('Google News did not answer in time', error)
      }
      throw new SearchFailed('Google News could not be reached', error)
    }
    if (!response.ok) {
      throw new SearchFailed(`Google News answered with status ${String(response.status)}`)
    }
    try {
      return await response.text()
    } catch (error) {
      throw new SearchFailed('Google News answered with a body that could not be read', error)
    }
  }

  private async keepSpacing(): Promise<void> {
    if (this.lastRequestAt !== undefined) {
      const left = this.lastRequestAt + this.options.requestSpacingMs - this.now()
      if (left > 0) {
        await this.sleep(left)
      }
    }
    this.lastRequestAt = this.now()
  }
}
