import type { FoundItems, TimeWindow } from '@quaerentor/kernel'
import { type FeedReader, FeedUnread } from '../../application/feed-reader.js'
import type { ItemSearcher } from '../../application/item-searcher.js'
import type { OutsideTally } from '../../application/outside-tally.js'
import { SearchFailed } from '../../application/search-failed.js'
import { NotAFeed, rssItemsOf } from '../rss/rss-feed.js'
import { bingNewsOf } from './bing-news-items.js'

const DAY_MS = 24 * 60 * 60 * 1000

export interface BingNewsSearcherOptions {
  /** The address of the feed's search, with no query. It is part of a bot's configuration, so a user can set it (I-52). */
  readonly url: string
  /** Reads the answer, through the door of the outside sources (its turn and limit) and the guards of any address a user gives. */
  readonly reader: FeedReader
  /** The market of Bing (`setmkt`), such as `uk-UA`. */
  readonly market: string
  /** What the run's requests to the source have cost at the door, which its sources read (28.2). */
  readonly tally?: OutsideTally
}

/** The ages that Bing's news filter (`qft=interval`) has: the last 24 hours, the last week and the last month. */
const INTERVAL = { Day: 7, Week: 8, Month: 9 } as const

/** The smallest of Bing's ages that holds the window: the search asks for it, and each item is held to the window by its own date after. */
export function intervalOf(window: TimeWindow): number {
  const days = (window.to.getTime() - window.from.getTime()) / DAY_MS
  if (days <= 1) return INTERVAL.Day
  return days <= 7 ? INTERVAL.Week : INTERVAL.Month
}

/**
 * The search through Bing News' RSS feed (28.6): `GET <url>?q=<query>&format=rss&setmkt=<market>&qft=interval="<age>"`, then the window applied to the items' own
 * dates, since the feed brings old items too. One request a query, tried again by the door's one rule (28.2), read as any feed is (the `FeedReader`), which for Bing News
 * is the door's: its pause between two requests is the service's limit of the source, kept by every process (28.1). It sends the words of the search, the market and
 * no key and nothing of a user. A failure, a refused address or an answer that is not a feed is a `SearchFailed`, which makes the search fail and never the run (8.1).
 */
export class BingNewsSearcher implements ItemSearcher {
  readonly tally: OutsideTally | undefined

  constructor(private readonly options: BingNewsSearcherOptions) {
    this.tally = options.tally
  }

  async search(query: string, window: TimeWindow): Promise<FoundItems[]> {
    const address = new URL(this.options.url)
    address.search = new URLSearchParams({
      q: query,
      format: 'rss',
      setmkt: this.options.market,
      qft: `interval="${String(intervalOf(window))}"`
    }).toString()
    const feed = await this.get(address.toString())
    try {
      return bingNewsOf(rssItemsOf(feed), window)
    } catch (error) {
      if (error instanceof NotAFeed) {
        throw new SearchFailed(`Bing News answered with a text that is ${error.message}`, error)
      }
      throw error
    }
  }

  private async get(address: string): Promise<string> {
    try {
      return await this.options.reader.read(address)
    } catch (error) {
      if (error instanceof FeedUnread) throw new SearchFailed(`Bing News could not be read: ${error.reason}`, error)
      throw error
    }
  }
}
