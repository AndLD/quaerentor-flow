/** The source of Google News' searches: the first one that goes through the door (28.1). */
export const GOOGLE_NEWS_SOURCE = 'google-news'

/** The source of Bing News' searches (28.6): a second search of the news of the world, which a bot's user switches on. */
export const BING_NEWS_SOURCE = 'bing-news'

/** The source of Tavily's searches (28.3): counted for each key, whose requests carry it. */
export const TAVILY_SOURCE = 'tavily'

/** The host of Google News' feed: a bot whose source asks another address (a user may set it) is not Google News, and takes none of its turns. */
const GOOGLE_NEWS_HOST = 'news.google.com'

/** The host of Bing News' feed, which a bot whose source asks another address (a user may set it) does not take the turns of either. */
const BING_NEWS_HOST = 'www.bing.com'

/** The source that an address of a feed belongs to: Google News and Bing News by their names, any other by the host that is asked. */
export function sourceOfAddress(address: string): string {
  const host = URL.parse(address)?.hostname.toLowerCase()
  if (host === undefined) return address
  if (host === GOOGLE_NEWS_HOST) return GOOGLE_NEWS_SOURCE
  return host === BING_NEWS_HOST ? BING_NEWS_SOURCE : host
}

/** The public address of the main server, which fetches built in: the only one until the fetching servers of 28.4. */
export const MAIN_ADDRESS = 'main'

/** The number of tries of a source when an admin has not set it: the first request is counted. */
export const DEFAULT_TRIES = 3
/** From one try (no second) to five. */
export const MIN_TRIES = 1
export const MAX_TRIES = 5

/** A pause between two requests of a source: each one is drawn within the range, the same number at both ends is a fixed pause. */
export interface PauseRange {
  readonly fromMs: number
  readonly toMs: number
}

/** What holds the requests of a source back; each part may be off (`null`), and a limit with every part off holds nothing. */
export interface SourceLimit {
  readonly pause: PauseRange | null
  /** The most requests in a minute, and in an hour. */
  readonly perMinute: number | null
  readonly perHour: number | null
  /** The most requests that are on their way at once. */
  readonly atOnce: number | null
  /** How many tries a request has, the first counted, from `MIN_TRIES` to `MAX_TRIES` (28.2). It holds nothing back: a source with only this is unlimited. */
  readonly tries: number
}

/** A source that nothing holds back: its requests go at once and Redis is not asked. */
export const NO_LIMIT: SourceLimit = { pause: null, perMinute: null, perHour: null, atOnce: null, tries: DEFAULT_TRIES }

/** The pause between two requests of an unofficial feed of news: 2 to 3 seconds, each drawn at random (record 0015). */
const NEWS_FEED_PAUSE: PauseRange = { fromMs: 2000, toMs: 3000 }

/**
 * The limits of the code, which a row of the table of limits replaces (28.5): all are off but those of Google News and of Bing News, 2 to 3 seconds apart
 * (Bing's own limit is unknown, so it starts with Google's, 28.6).
 */
export const DEFAULT_LIMITS: Readonly<Record<string, SourceLimit>> = {
  [GOOGLE_NEWS_SOURCE]: { ...NO_LIMIT, pause: NEWS_FEED_PAUSE },
  [BING_NEWS_SOURCE]: { ...NO_LIMIT, pause: NEWS_FEED_PAUSE }
}

export function isUnlimited(limit: SourceLimit): boolean {
  return (
    (limit.pause === null || limit.pause.toMs <= 0) &&
    limit.perMinute === null &&
    limit.perHour === null &&
    limit.atOnce === null
  )
}

/** One pause within the range, by a `chance` in [0, 1): never under its start nor over its end. */
export function drawPause(range: PauseRange | null, chance: () => number): number {
  if (range === null) return 0
  const { fromMs, toMs } = range
  if (toMs <= fromMs) return Math.max(0, fromMs)
  return Math.min(toMs, Math.max(fromMs, fromMs + Math.floor(chance() * (toMs - fromMs + 1))))
}

/**
 * The seconds or the date that a `Retry-After` header names, as the milliseconds to wait from `now`; nothing for a value that is neither or is
 * in the past (a site that says "now" asks for no wait).
 */
export function retryAfterOf(header: string | undefined, now: Date): number | undefined {
  const text = header?.trim()
  if (text === undefined || text === '') return undefined
  if (/^\d+$/.test(text)) return Number(text) * 1000
  const date = Date.parse(text)
  if (Number.isNaN(date)) return undefined
  const wait = date - now.getTime()
  return wait > 0 ? wait : undefined
}
