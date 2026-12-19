import type { FoundItems } from '@quaerentor/kernel'
import type { TimeWindow } from '@quaerentor/kernel'
import type { RssItem } from '../rss/rss-feed.js'

/** The title without the ` - <outlet>` that Google News adds at its end. */
function titleOf(title: string, outlet: string): string {
  const suffix = ` - ${outlet}`
  return outlet !== '' && title.endsWith(suffix) ? title.slice(0, -suffix.length).trim() : title
}

/** The host of an http(s) address, or none. */
function hostOf(address: string): string | undefined {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.hostname : undefined
  } catch {
    return undefined
  }
}

function candidatesOf(item: RssItem, window: TimeWindow): FoundItems | undefined {
  const { title, link, pubDate, source } = item
  const outlet = source === undefined ? undefined : hostOf(source.url)
  const publishedAt = pubDate === undefined ? undefined : new Date(pubDate)
  if (
    title === undefined ||
    link === undefined ||
    hostOf(link) === undefined ||
    source === undefined ||
    outlet === undefined ||
    publishedAt === undefined ||
    Number.isNaN(publishedAt.getTime()) ||
    publishedAt < window.from ||
    publishedAt >= window.to
  ) {
    return undefined
  }
  const named = titleOf(title, source.name)
  return named === '' ? undefined : { title: named, link, source: outlet, summary: '', publishedAt }
}

/**
 * The news of the items of a Google News feed that were published inside the window, newest first (task 8.2): the title without the
 * outlet's name, Google's link, the outlet's domain from the item's `<source url>`, and no text, so the selection judges the title and the
 * outlet. An item without a title, a link to a web page, an outlet or a time it was published is dropped.
 */
export function googleNewsOf(items: readonly RssItem[], window: TimeWindow): FoundItems[] {
  return items
    .map((item) => candidatesOf(item, window))
    .filter((news) => news !== undefined)
    .sort((first, second) => second.publishedAt.getTime() - first.publishedAt.getTime())
}
