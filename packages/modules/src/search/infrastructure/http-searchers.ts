import type { Logger } from '@quaerentor/kernel'
import type { KeyFinding } from '../../accounts/index.js'
import type { ActiveOutlets } from '../application/active-outlets.js'
import type { ItemSearcher } from '../application/item-searcher.js'
import type { SearcherFactory } from '../application/searcher-factory.js'
import { SourceKind, type SourceSettings } from '../domain/source-settings.js'
import type { OutsideDoor } from '../application/outside-door.js'
import { OutsideRequests, OUTSIDE_TURN_WAIT_MS } from '../application/outside-requests.js'
import { FEEDS_SOURCE } from '../domain/fetching-servers.js'
import { sourceOfAddress, TAVILY_SOURCE } from '../domain/outside-limit.js'
import { HtmlPageReader } from './data-requests/html-page-reader.js'
import { BingNewsSearcher } from './bing-news/bing-news-searcher.js'
import { GoogleNewsSearcher } from './google-news/google-news-searcher.js'
import { GuardedFeedReader } from './rss/guarded-feed-reader.js'
import { RssFeedsSearcher } from './rss/rss-feeds-searcher.js'
import { tavilyDoorSend } from './tavily/tavily-door-send.js'
import { TavilySearcher } from './tavily/tavily-searcher.js'

/** How long a request of Google News or of Bing News may wait for its turn: many bots may start at once, and a search that comes late is not lost (28.2). */
export const GOOGLE_NEWS_TURN_WAIT_MS = 30 * 60 * 1000

/**
 * The searches of 0.1.0's adapters, for a bot's sources: Tavily with its user's key, Google News' and Bing News' feeds and the bot's feeds, every one read through the
 * door (record 0015), which holds the limits of each source, tries a request again by the one rule and counts it.
 */
export class HttpSearchers implements SearcherFactory {
  private readonly tavilySend: ReturnType<typeof tavilyDoorSend>
  private readonly pages = new HtmlPageReader()

  constructor(
    private readonly tavilyApiUrl: string,
    private readonly door: OutsideDoor,
    private readonly log: Logger
  ) {
    this.tavilySend = tavilyDoorSend(door)
  }

  searcherOf(
    settings: SourceSettings,
    tavilyKey: string | null,
    outlets: ActiveOutlets,
    keyFound?: KeyFinding,
    requests?: (url: string, init: RequestInit) => Promise<Response>
  ): ItemSearcher {
    switch (settings.kind) {
      case SourceKind.Tavily:
        return new TavilySearcher({
          apiKey: tavilyKey ?? '',
          apiUrl: this.tavilyApiUrl,
          domains: settings.domains,
          outlets,
          ...(settings.language && { language: settings.language }),
          ...(keyFound && { keyFound }),
          // The user's key is sent through the door; the key of the service goes through its pool, whose own send is the door's
          fetch: requests ?? this.tavilySend,
          tally: this.door.tallyOf(TAVILY_SOURCE)
        })
      case SourceKind.GoogleNewsRss: {
        // One tally for the run's reading of the source: its requests keep it and the run's sources read it (28.2)
        const source = sourceOfAddress(settings.url)
        const tally = this.door.tallyOf(source)
        return new GoogleNewsSearcher({
          url: settings.url,
          reader: new GuardedFeedReader(this.door.requestsOf(source, GOOGLE_NEWS_TURN_WAIT_MS, undefined, tally)),
          edition: settings.edition,
          tally
        })
      }
      case SourceKind.BingNewsRss: {
        const source = sourceOfAddress(settings.url)
        const tally = this.door.tallyOf(source)
        return new BingNewsSearcher({
          url: settings.url,
          reader: new GuardedFeedReader(this.door.requestsOf(source, GOOGLE_NEWS_TURN_WAIT_MS, undefined, tally)),
          market: settings.market,
          tally
        })
      }
      default: {
        // The feeds of a run are many sources, one for each host: each has its ten minutes, and the run's tally adds them up (28.3)
        const total = this.door.tallyOf(FEEDS_SOURCE, { patienceMs: Number.POSITIVE_INFINITY })
        const requests = new OutsideRequests(this.door, this.pages, { maxWaitMs: OUTSIDE_TURN_WAIT_MS, total })
        return new RssFeedsSearcher({
          feeds: settings.feeds,
          outlets,
          reader: new GuardedFeedReader(requests),
          tally: total,
          onFeedFailed: (feed, reason) => {
            this.log.warn({ feed: feed.url, reason }, 'a feed of a bot failed')
          }
        })
      }
    }
  }
}
