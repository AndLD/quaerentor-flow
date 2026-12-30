import type { Logger } from '@quaerentor/kernel'
import type { KeyFinding } from '../../accounts/index.js'
import type { ActiveOutlets } from '../application/active-outlets.js'
import type { FeedReader } from '../application/feed-reader.js'
import type { ItemSearcher } from '../application/item-searcher.js'
import type { SearcherFactory } from '../application/searcher-factory.js'
import { SourceKind, type SourceSettings } from '../domain/source-settings.js'
import type { OutsideDoor } from '../application/outside-door.js'
import { GOOGLE_NEWS_SOURCE } from '../domain/outside-limit.js'
import { GoogleNewsSearcher } from './google-news/google-news-searcher.js'
import { GuardedFeedReader } from './rss/guarded-feed-reader.js'
import { RssFeedsSearcher } from './rss/rss-feeds-searcher.js'
import { TavilySearcher } from './tavily/tavily-searcher.js'

/** How long a request of Google News may wait for its turn: many bots may start at once, and a search that comes late is not lost (28.2). */
export const GOOGLE_NEWS_TURN_WAIT_MS = 30 * 60 * 1000

/**
 * The searches of 0.1.0's adapters, for a bot's sources: Tavily with its user's key, Google News' feed (read through the door, which holds the
 * pause between its requests), and the bot's feeds (read by `feeds`).
 */
export class HttpSearchers implements SearcherFactory {
  private readonly googleNews: FeedReader

  constructor(
    private readonly tavilyApiUrl: string,
    private readonly feeds: FeedReader,
    door: OutsideDoor,
    private readonly log: Logger
  ) {
    this.googleNews = new GuardedFeedReader(door.requestsOf(GOOGLE_NEWS_SOURCE, GOOGLE_NEWS_TURN_WAIT_MS))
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
          ...(requests && { fetch: requests })
        })
      case SourceKind.GoogleNewsRss:
        return new GoogleNewsSearcher({
          url: settings.url,
          reader: this.googleNews,
          edition: settings.edition
        })
      default:
        return new RssFeedsSearcher({
          feeds: settings.feeds,
          outlets,
          reader: this.feeds,
          onFeedFailed: (feed, reason) => {
            this.log.warn({ feed: feed.url, reason }, 'a feed of a bot failed')
          }
        })
    }
  }
}
