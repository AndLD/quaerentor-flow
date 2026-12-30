import { type FeedReader, FeedUnread } from '../../application/feed-reader.js'
import { SearchFailed } from '../../application/search-failed.js'
import type { ItemSearcher } from '../../application/item-searcher.js'
import type { FoundItems } from '@quaerentor/kernel'
import type { GoogleNewsEdition } from '../../domain/source-settings.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { NotAFeed, rssItemsOf } from '../rss/rss-feed.js'
import { googleNewsOf } from './google-news-items.js'
import type { OutsideTally } from '../../application/outside-tally.js'

const DAY_MS = 24 * 60 * 60 * 1000

export interface GoogleNewsSearcherOptions {
  /** The address of the feed's search, with no query. It is part of a bot's configuration, so a user can set it (I-52). */
  readonly url: string
  /** Reads the answer, through the door of the outside sources (its turn and limit) and the guards of any address a user gives. */
  readonly reader: FeedReader
  readonly edition: GoogleNewsEdition
  /** What the run's requests to the source have cost at the door, which its sources read (28.2). */
  readonly tally?: OutsideTally
}

/** The age of the news a query asks for (`when:`): the whole days that hold the window, at least one. */
export function ageOf(window: TimeWindow): string {
  const days = Math.max(1, Math.ceil((window.to.getTime() - window.from.getTime()) / DAY_MS))
  return `when:${String(days)}d`
}

/**
 * The search through Google News' RSS feed (task 8.2): `GET <url>?q=<query> when:<days>d&hl&gl&ceid` of the owner's edition, then the
 * window applied to the publication times. One request a query, tried again by the door's one rule (28.2), read as any feed is (the `FeedReader`), which for Google News
 * is the door's: its pause between two requests is the service's limit of the source, kept by every process (28.1). A failure, a refused
 * address or an answer that is not a feed is a `SearchFailed`, which makes the source fail for the run (8.1) and never the run.
 */
export class GoogleNewsSearcher implements ItemSearcher {
  readonly tally: OutsideTally | undefined

  constructor(private readonly options: GoogleNewsSearcherOptions) {
    this.tally = options.tally
  }

  async search(query: string, window: TimeWindow): Promise<FoundItems[]> {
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
    try {
      return await this.options.reader.read(address)
    } catch (error) {
      if (error instanceof FeedUnread) throw new SearchFailed(`Google News could not be read: ${error.reason}`, error)
      throw error
    }
  }
}
