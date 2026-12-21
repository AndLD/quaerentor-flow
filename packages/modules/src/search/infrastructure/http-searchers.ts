import type { Logger } from '@quaerentor/kernel'
import type { KeyFinding } from '../../accounts/index.js'
import type { ActiveOutlets } from '../application/active-outlets.js'
import type { FeedReader } from '../application/feed-reader.js'
import type { ItemSearcher } from '../application/item-searcher.js'
import type { SearcherFactory } from '../application/searcher-factory.js'
import { SourceKind, type SourceSettings } from '../domain/source-settings.js'
import { GoogleNewsSearcher } from './google-news/google-news-searcher.js'
import { RequestPacer } from './google-news/request-pacer.js'
import { RssFeedsSearcher } from './rss/rss-feeds-searcher.js'
import { TavilySearcher } from './tavily/tavily-searcher.js'

/** The searches of 0.1.0's adapters, for a bot's sources: Tavily with its user's key, Google News' feed, and the bot's feeds (both read by `feeds`). */
export class HttpSearchers implements SearcherFactory {
  private readonly googleNewsPacer = new RequestPacer()

  constructor(
    private readonly tavilyApiUrl: string,
    private readonly feeds: FeedReader,
    private readonly log: Logger
  ) {}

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
          reader: this.feeds,
          edition: settings.edition,
          requestSpacingMs: settings.requestSpacingMs,
          pacer: this.googleNewsPacer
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
