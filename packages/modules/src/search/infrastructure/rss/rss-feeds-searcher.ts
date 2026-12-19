import { type FeedReader, FeedUnread } from '../../application/feed-reader.js'
import { SearchFailed } from '../../application/search-failed.js'
import type { NewsSearcher } from '../../application/item-searcher.js'
import type { FoundNews } from '@quaerentor/kernel'
import type { RssFeed } from '../../domain/source-settings.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { hasTerm } from '../../domain/topic-terms.js'
import { feedItemsOf } from './rss-feed.js'
import { feedNewsOf } from './rss-feed-candidates.js'

export interface RssFeedsSearcherOptions {
  /** The owner's feeds. */
  readonly feeds: readonly RssFeed[]
  /** The owner's feeds with those of the active outlets the runs found (task 8.5), read once a run; without it, the owner's alone. */
  readonly outlets?: { feeds(owner: readonly RssFeed[]): Promise<RssFeed[]> }
  /** Told of a feed that failed in a run, which goes on with the others. */
  readonly onFeedFailed: (feed: RssFeed, reason: string, error?: unknown) => void
  readonly reader: FeedReader
}

/** The feeds with each address once, whichever outlets name it (I-21), `www.` aside; the first to name it keeps it. */
function eachOnce(feeds: readonly RssFeed[]): RssFeed[] {
  const byAddress = new Map<string, RssFeed>()
  for (const feed of feeds) {
    const address = feed.url.replace(/^(https?:\/\/)www\./i, '$1')
    if (!byAddress.has(address)) {
      byAddress.set(address, feed)
    }
  }
  return [...byAddress.values()]
}

/**
 * The outlets' own feeds as a source (task 8.3). A feed has no search, so the first query of a run reads every feed once, at the same time,
 * and each query of the run keeps the news of the window whose title or summary has one of its terms, newest first. A feed that fails is
 * reported and left out of the run; the source fails (`SearchFailed`) only when every feed does. With no feed it finds nothing.
 */
export class RssFeedsSearcher implements NewsSearcher {
  private run: { readonly key: string; readonly news: Promise<FoundNews[]> } | undefined

  constructor(private readonly options: RssFeedsSearcherOptions) {}

  async search(_query: string, window: TimeWindow, terms: readonly string[]): Promise<FoundNews[]> {
    const news = await this.newsOf(window)
    return news.filter(({ title, summary }) => hasTerm(`${title} ${summary}`, terms))
  }

  /** The news of every feed in the window: read once for a window, so once a run. */
  private newsOf(window: TimeWindow): Promise<FoundNews[]> {
    const key = `${window.from.toISOString()}/${window.to.toISOString()}`
    if (this.run?.key !== key) {
      this.run = { key, news: this.readAll(window) }
    }
    return this.run.news
  }

  private async readAll(window: TimeWindow): Promise<FoundNews[]> {
    const { onFeedFailed, outlets } = this.options
    const feeds = eachOnce(outlets === undefined ? this.options.feeds : await outlets.feeds(this.options.feeds))
    const read = await Promise.allSettled(feeds.map((feed) => this.read(feed, window)))
    const failures: string[] = []
    const news: FoundNews[] = []
    read.forEach((result, index) => {
      const feed = feeds[index] as RssFeed
      if (result.status === 'fulfilled') {
        news.push(...result.value)
      } else {
        const reason = result.reason instanceof FeedUnread ? result.reason.reason : String(result.reason)
        failures.push(`${feed.domain}: ${reason}`)
        onFeedFailed(feed, reason, result.reason)
      }
    })
    if (feeds.length > 0 && failures.length === feeds.length) {
      throw new SearchFailed(`every feed failed: ${failures.join('; ')}`)
    }
    return news.sort((first, second) => second.publishedAt.getTime() - first.publishedAt.getTime())
  }

  private async read(feed: RssFeed, window: TimeWindow): Promise<FoundNews[]> {
    const text = await this.options.reader.read(feed.url)
    try {
      return feedNewsOf(feedItemsOf(text), feed.domain, window)
    } catch (error) {
      throw new FeedUnread(
        `the feed answered with a text that is ${error instanceof Error ? error.message : String(error)}`,
        {
          cause: error
        }
      )
    }
  }
}
