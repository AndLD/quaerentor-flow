import { type FeedReader, FeedUnread } from '../../application/feed-reader.js'
import { SearchFailed } from '../../application/search-failed.js'
import type { NewsSearcher } from '../../application/news-searcher.js'
import type { FoundNews } from '@quaerentor/kernel'
import type { GoogleNewsEdition } from '../../domain/news-source.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { wait } from '../../../http/index.js'
import { NotAFeed, rssItemsOf } from '../rss/rss-feed.js'
import { googleNewsOf } from './google-news-items.js'

const DAY_MS = 24 * 60 * 60 * 1000

export interface GoogleNewsSearcherOptions {
  /** The address of the feed's search, with no query. It is part of a bot's configuration, so a user can set it (I-52). */
  readonly url: string
  /** Reads the answer, through the guards of any address a user gives. */
  readonly reader: FeedReader
  readonly edition: GoogleNewsEdition
  /** The shortest time between two requests, in milliseconds: an unofficial feed is asked gently. */
  readonly requestSpacingMs: number
  /** Waits before a request that comes too soon after the last one; a test passes a fake. */
  readonly sleep?: (ms: number) => Promise<void>
  /** The time now, in milliseconds; a test passes a fake. */
  readonly now?: () => number
}

/** The age of the news a query asks for (`when:`): the whole days that hold the window, at least one. */
export function ageOf(window: TimeWindow): string {
  const days = Math.max(1, Math.ceil((window.to.getTime() - window.from.getTime()) / DAY_MS))
  return `when:${String(days)}d`
}

/**
 * The news search through Google News' RSS feed (task 8.2): `GET <url>?q=<query> when:<days>d&hl&gl&ceid` of the owner's edition, then the
 * window applied to the publication times. One request a query and none retried, at least `requestSpacingMs` apart, read as any feed is
 * (the `FeedReader`): a failure, a refused address or an answer that is not a feed is a `SearchFailed`, which makes the source fail for
 * the run (8.1) and never the run.
 */
export class GoogleNewsSearcher implements NewsSearcher {
  private readonly sleep: (ms: number) => Promise<void>
  private readonly now: () => number
  private lastRequestAt: number | undefined

  constructor(private readonly options: GoogleNewsSearcherOptions) {
    this.sleep = options.sleep ?? wait
    this.now = options.now ?? Date.now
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
    try {
      return await this.options.reader.read(address)
    } catch (error) {
      if (error instanceof FeedUnread) throw new SearchFailed(`Google News could not be read: ${error.reason}`, error)
      throw error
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
