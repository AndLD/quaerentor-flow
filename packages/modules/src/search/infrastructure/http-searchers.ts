import type { Logger } from '@quaerentor/kernel'
import type { KeyFinding } from '../../accounts/index.js'
import type { ActiveOutlets } from '../application/active-outlets.js'
import type { FeedReader } from '../application/feed-reader.js'
import type { NewsSearcher } from '../application/news-searcher.js'
import type { SearcherFactory } from '../application/searcher-factory.js'
import { SourceKind, type SourceSettings } from '../domain/news-source.js'
import { GoogleNewsSearcher } from './google-news/google-news-searcher.js'
import { RequestPacer } from './google-news/request-pacer.js'
import { RssFeedsSearcher } from './rss/rss-feeds-searcher.js'
import { TavilyNewsSearcher } from './tavily/tavily-news-searcher.js'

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
    keyFound?: KeyFinding
  ): NewsSearcher {
    switch (settings.kind) {
      case SourceKind.Tavily:
        return new TavilyNewsSearcher({
          apiKey: tavilyKey ?? '',
          apiUrl: this.tavilyApiUrl,
          domains: settings.domains,
          outlets,
          ...(settings.language && { language: settings.language }),
          ...(keyFound && { keyFound })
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
