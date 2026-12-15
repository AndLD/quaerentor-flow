import { SearchFailed } from '../../application/search-failed.js'
import type { NewsSearcher } from '../../application/news-searcher.js'
import type { FoundNews } from '@quaerentor/kernel'
import type { RssFeed } from '../../domain/news-source.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { hasTerm } from '../../domain/topic-terms.js'
import { feedItemsOf } from './rss-feed.js'
import { feedNewsOf } from './rss-feed-news.js'

const REQUEST_TIMEOUT_MS = 30_000

export interface RssFeedsSearcherOptions {
  /** The owner's feeds. */
  readonly feeds: readonly RssFeed[]
  /** The owner's feeds with those of the active outlets the runs found (task 8.5), read once a run; without it, the owner's alone. */
  readonly outlets?: { feeds(owner: readonly RssFeed[]): Promise<RssFeed[]> }
  /** Told of a feed that answered in a run, with how many items (task 8.8). */
  readonly onFeedRead?: (feed: RssFeed, items: number) => void
  /** Told of a feed that failed in a run, which goes on with the others. */
  readonly onFeedFailed: (feed: RssFeed, reason: string, error?: unknown) => void
  readonly requestTimeoutMs?: number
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

/** A feed that could not be read, and why. */
class FeedFailed extends Error {
  constructor(
    readonly reason: string,
    options?: ErrorOptions
  ) {
    super(reason, options)
    this.name = 'FeedFailed'
  }
}

/**
 * The outlets' own feeds as a source (task 8.3). A feed has no search, so the first query of a run reads every feed once, at the same time,
 * and each query of the run keeps the news of the window whose title or summary has one of its terms, newest first. A feed that fails is
 * reported and left out of the run; the source fails (`SearchFailed`) only when every feed does. With no feed it finds nothing.
 */
export class RssFeedsSearcher implements NewsSearcher {
  private readonly requestTimeoutMs: number
  private run: { readonly key: string; readonly news: Promise<FoundNews[]> } | undefined

  constructor(private readonly options: RssFeedsSearcherOptions) {
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  }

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
        const reason = result.reason instanceof FeedFailed ? result.reason.reason : String(result.reason)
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
    const text = await this.get(feed.url)
    try {
      const items = feedItemsOf(text)
      this.options.onFeedRead?.(feed, items.length)
      return feedNewsOf(items, feed.domain, window)
    } catch (error) {
      throw new FeedFailed(
        `the feed answered with a text that is ${error instanceof Error ? error.message : String(error)}`,
        {
          cause: error
        }
      )
    }
  }

  private async get(address: string): Promise<string> {
    let response: Response
    try {
      response = await fetch(address, {
        headers: { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
        signal: AbortSignal.timeout(this.requestTimeoutMs)
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new FeedFailed('the feed did not answer in time', { cause: error })
      }
      throw new FeedFailed('the feed could not be reached', { cause: error })
    }
    if (!response.ok) {
      throw new FeedFailed(`the feed answered with status ${String(response.status)}`)
    }
    try {
      return await response.text()
    } catch (error) {
      throw new FeedFailed('the feed answered with a body that could not be read', { cause: error })
    }
  }
}
