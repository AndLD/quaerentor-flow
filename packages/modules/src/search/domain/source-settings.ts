/** The kinds of the sources of the search (task 8.1): Tavily, Google News' RSS feed (8.2), Bing News' RSS feed (28.6) and the outlets' own RSS feeds (8.3). */
export const SourceKind = {
  Tavily: 'tavily',
  GoogleNewsRss: 'google-news-rss',
  BingNewsRss: 'bing-news-rss',
  Rss: 'rss'
} as const

export type SourceKind = (typeof SourceKind)[keyof typeof SourceKind]

/** What every source of the sources file has. */
interface SourceSettingsBase {
  /** Lower-case letters, digits and hyphens; the id that `foundBy`, `/breakdown` and `/source` name. */
  readonly id: string
  /** Whether a run asks the source, unless an administrator switched it from the admin bot. */
  readonly enabled: boolean
  /** The most candidates the source gives a run, shared evenly by its queries: it keeps the model's selection request within its free tier. */
  readonly maxCandidates: number
}

/** The language of the results Tavily is asked for (issue I-9). */
export interface SearchLanguage {
  /** The language's code, such as `uk`: Tavily prefers results in it. */
  readonly code: string
  /** Whether Tavily keeps only the results in the language, rather than preferring them. */
  readonly strict: boolean
}

/** Tavily, the web search in its news topic (design record 0001). */
export interface TavilySourceSettings extends SourceSettingsBase {
  readonly kind: typeof SourceKind.Tavily
  /** The budget of searches a run: a run whose criteria have more queries does not ask the source. */
  readonly searchesPerRun: number
  /** The outlets Tavily searches (issue I-9); none searches every outlet. */
  readonly domains: readonly string[]
  /** The language of the results; none asks for no language. */
  readonly language?: SearchLanguage
}

/** The edition of Google News a search reads: its `hl`, `gl` and `ceid` parameters, such as `uk`, `UA` and `UA:uk` for the Ukrainian one. */
export interface GoogleNewsEdition {
  readonly hl: string
  readonly gl: string
  readonly ceid: string
}

/** The search of Google News' RSS feed (task 8.2): an unofficial feed whose terms record 0001 states, one request a query. */
export interface GoogleNewsRssSourceSettings extends SourceSettingsBase {
  readonly kind: typeof SourceKind.GoogleNewsRss
  /** The budget of requests a run: a run whose criteria have more queries does not ask the source. */
  readonly searchesPerRun: number
  readonly edition: GoogleNewsEdition
  /** The address of the feed's search, `https://news.google.com/rss/search` unless a test points it at a stub. */
  readonly url: string
  /**
   * Read no more since 28.1: the pause between two requests of Google News is the service's limit of the source (record 0015), for every bot. The number stays in
   * the versions that are kept, so that going back to a release that reads it is safe.
   */
  readonly requestSpacingMs: number
}

/** The search of Bing News' RSS feed (28.6): an unofficial feed with no key, which finds less than Google News and is an addition to it; one request a query. */
export interface BingNewsRssSourceSettings extends SourceSettingsBase {
  readonly kind: typeof SourceKind.BingNewsRss
  /** The budget of requests a run: a run whose criteria have more queries does not ask the source. */
  readonly searchesPerRun: number
  /** The market of Bing (`setmkt`), such as `uk-UA`: the language and the country of the news. */
  readonly market: string
  /** The address of the feed's search, `https://www.bing.com/news/search` unless a test points it at a stub. */
  readonly url: string
}

/** An outlet's own feed, RSS 2.0 or Atom: the outlet's domain, which names it in `foundBy` (`rss:<domain>`), and the feed's address. */
export interface RssFeed {
  readonly domain: string
  readonly url: string
}

/**
 * The outlets' own feeds (task 8.3): no search, so each run reads every feed once and keeps the items of its window that have a word of a
 * query's terms. It has no budget of searches.
 */
export interface RssSourceSettings extends SourceSettingsBase {
  readonly kind: typeof SourceKind.Rss
  /** The feeds the owner lists; 8.5 adds the feeds of the outlets the runs find. */
  readonly feeds: readonly RssFeed[]
}

/** What a new source of feeds may give a run: the first run of the bot's Google News source (the bot's own, and the one a run makes of the found feeds, I-239). */
export const FEED_SOURCE_CANDIDATES = 30

/** The id of a source of feeds that no source of the bot has (`rss`, then `rss-2`...); the page of a run names the source by it. */
export function freeFeedSourceId(taken: Iterable<string>): string {
  const ids = new Set(taken)
  let id = 'rss'
  for (let n = 2; ids.has(id); n += 1) id = `rss-${String(n)}`
  return id
}

/**
 * The source of feeds that a run makes for a bot with none in its settings (I-239), so that the feeds of the sites its runs found are read: switched on,
 * with the numbers that a new source of feeds gets, and no feed of its own. It is never written into the settings.
 */
export function foundFeedsSourceOf(sources: readonly SourceSettings[]): RssSourceSettings {
  return {
    id: freeFeedSourceId(sources.map(({ id }) => id)),
    kind: SourceKind.Rss,
    enabled: true,
    maxCandidates: FEED_SOURCE_CANDIDATES,
    feeds: []
  }
}

/** One source of the sources file, with the settings of its kind. */
export type SourceSettings =
  TavilySourceSettings | GoogleNewsRssSourceSettings | BingNewsRssSourceSettings | RssSourceSettings

/** The budget of searches a run of the source, or none for a source that does not search (the outlets' feeds). */
export function searchBudgetOf(settings: SourceSettings): number | undefined {
  return settings.kind === SourceKind.Rss ? undefined : settings.searchesPerRun
}

/** The id that names an outlet's feed in `foundBy` and `/breakdown`: `rss:<domain>`. */
export function feedSourceIdOf(domain: string): string {
  return `rss:${domain}`
}

/** A source that failed in a run, and why: the run went on with the others. */
export interface SourceFailure {
  readonly sourceId: string
  readonly reason: string
}

/** The most candidates a source gives one query of a run of `queries` queries: its cap shared evenly, at least one. */
export function candidatesPerQuery(maxCandidates: number, queries: number): number {
  return Math.max(1, Math.floor(maxCandidates / Math.max(1, queries)))
}
