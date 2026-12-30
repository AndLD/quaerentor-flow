import type { FoundItems } from '@quaerentor/kernel'
import { feedSourceIdOf } from '../../domain/source-settings.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { MAX_SUMMARY_LENGTH } from '../tavily/tavily-results.js'
import type { RssItem } from './rss-feed.js'

const TAG = /<[^>]*>/g
const SPACES = /\s+/g

/** The host of an http(s) address, or none. */
function hostOf(address: string): string | undefined {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.hostname : undefined
  } catch {
    return undefined
  }
}

/** The text of an item's summary: its markup dropped, its spaces made one, cut as Tavily's content is. */
export function summaryOf(description: string | undefined): string {
  return (description ?? '').replace(TAG, ' ').replace(SPACES, ' ').trim().slice(0, MAX_SUMMARY_LENGTH)
}

function candidatesOf(item: RssItem, feedId: string, window: TimeWindow): FoundItems | undefined {
  const title = item.title?.replace(TAG, ' ').replace(SPACES, ' ').trim()
  const link = item.link?.trim()
  const outlet = link === undefined ? undefined : hostOf(link)
  const publishedAt = item.pubDate === undefined ? undefined : new Date(item.pubDate)
  if (
    title === undefined ||
    title === '' ||
    link === undefined ||
    outlet === undefined ||
    publishedAt === undefined ||
    Number.isNaN(publishedAt.getTime()) ||
    publishedAt < window.from ||
    publishedAt >= window.to
  ) {
    return undefined
  }
  return { title, link, source: outlet, summary: summaryOf(item.description), publishedAt, finder: feedId }
}

/**
 * The candidates of the items of an outlet's feed that were published inside the window, newest first (task 8.3): the title, the article's own link
 * and its host, the summary without markup and cut as Tavily's content is, the time, and `rss:<domain>` as the finder. An item without a
 * title, a link to an article or a time it was published is dropped.
 */
export function feedCandidatesOf(items: readonly RssItem[], domain: string, window: TimeWindow): FoundItems[] {
  const feedId = feedSourceIdOf(domain)
  return items
    .map((item) => candidatesOf(item, feedId, window))
    .filter((candidate) => candidate !== undefined)
    .sort((first, second) => second.publishedAt.getTime() - first.publishedAt.getTime())
}
