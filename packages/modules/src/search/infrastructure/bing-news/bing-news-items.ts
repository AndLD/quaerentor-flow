import { isIP } from 'node:net'
import type { FoundItems, TimeWindow } from '@quaerentor/kernel'
import { hostOf, isForbiddenAddress } from '../../domain/data-request.js'
import type { RssItem } from '../rss/rss-feed.js'
import { summaryOf } from '../rss/rss-feed-candidates.js'

const TAG = /<[^>]*>/g
const SPACES = /\s+/g

/** The longest address of an article that is taken: a feed from outside may hold any text. */
const MAX_ADDRESS_LENGTH = 2048

/** The names that never stand for an outlet on the open web. */
const INTERNAL_ENDING = /\.(?:local|localhost|internal|lan|home|intranet)$/

/** Bing's own host, and any above or under it: a link that goes back to Bing leads to no article. */
const isBingHost = (host: string): boolean => host === 'bing.com' || host.endsWith('.bing.com')

/**
 * The article's own address that a link of Bing News carries (`…/news/apiclick.aspx?…&url=<the article's address>&…`), checked as any address that comes from outside: http or
 * https, no credentials, a host of a public name (no address in numbers of a private, loopback or reserved range, no name that stands for a machine of a
 * network), not Bing itself, of a sane length. Nothing when the link carries none or it fails a check; the item is left out then, since it names no article and no outlet.
 */
export function articleAddressOf(link: string): URL | undefined {
  const carried = URL.parse(link)?.searchParams.get('url')
  if (carried === null || carried === undefined || carried.length > MAX_ADDRESS_LENGTH) return undefined
  const article = URL.parse(carried.trim())
  if (article === null || (article.protocol !== 'https:' && article.protocol !== 'http:')) return undefined
  if (article.username !== '' || article.password !== '') return undefined
  const host = hostOf(article)
  if (host === '' || isBingHost(host) || INTERNAL_ENDING.test(host)) return undefined
  if (isIP(host) !== 0) return isForbiddenAddress(host) ? undefined : article
  return host.includes('.') ? article : undefined
}

function candidatesOf(item: RssItem, window: TimeWindow): FoundItems | undefined {
  const title = item.title?.replace(TAG, ' ').replace(SPACES, ' ').trim()
  const article = item.link === undefined ? undefined : articleAddressOf(item.link)
  const publishedAt = item.pubDate === undefined ? undefined : new Date(item.pubDate)
  if (
    title === undefined ||
    title === '' ||
    article === undefined ||
    publishedAt === undefined ||
    Number.isNaN(publishedAt.getTime()) ||
    publishedAt < window.from ||
    publishedAt >= window.to
  ) {
    return undefined
  }
  return { title, link: article.href, source: hostOf(article), summary: summaryOf(item.description), publishedAt }
}

/**
 * The news of the items of a Bing News feed that were published inside the window, newest first (28.6): the title, the article's own address (never Bing's link, so that
 * the post links the article, the outlet is its host and the same article from another source is the same link), the snippet as the summary, and the time. The feed brings
 * old items too, so each is held to the window by its own date. An item without a title, a time, or an article address that passes the checks is left out.
 */
export function bingNewsOf(items: readonly RssItem[], window: TimeWindow): FoundItems[] {
  return items
    .map((item) => candidatesOf(item, window))
    .filter((news) => news !== undefined)
    .sort((first, second) => second.publishedAt.getTime() - first.publishedAt.getTime())
}
