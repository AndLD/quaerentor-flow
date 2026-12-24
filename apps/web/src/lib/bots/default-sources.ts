import { BOT_LANGUAGE, type BotLanguage, GOOGLE_NEWS_RSS_URL, type Source, SOURCE_KIND } from '@quaerentor/contracts'

/** The edition of Google News that each language reads (the product's bots, Language). */
const EDITION: Readonly<Record<BotLanguage, { hl: string; gl: string; ceid: string }>> = {
  [BOT_LANGUAGE.Ukrainian]: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
  [BOT_LANGUAGE.English]: { hl: 'en', gl: 'US', ceid: 'US:en' },
  // The edition of Ukraine in Russian (I-92); the outlets of Russia it lists are left to I-94
  [BOT_LANGUAGE.Russian]: { hl: 'ru', gl: 'UA', ceid: 'UA:ru' }
}

/** What one search of a new source may bring to the selection, and how many searches a run makes of it: the first query's. */
const FIRST_BUDGET = { maxCandidates: 30, searchesPerRun: 1 } as const

/** The kinds of sources that search by a bot's queries, which every bot may use; the feeds come from the library (12.15). */
export type SearchServiceKind = typeof SOURCE_KIND.GoogleNewsRss | typeof SOURCE_KIND.Tavily

/** The keyless source of Google News, in the edition of a language. */
export const googleNewsSourceOf = (language: BotLanguage): Source => ({
  id: 'google-news',
  kind: SOURCE_KIND.GoogleNewsRss,
  enabled: true,
  ...FIRST_BUDGET,
  edition: EDITION[language],
  url: GOOGLE_NEWS_RSS_URL,
  requestSpacingMs: 2000
})

/** The web search of Tavily, which prefers the results in a language and needs its user's key. */
const tavilySourceOf = (language: BotLanguage): Source => ({
  id: 'tavily',
  kind: SOURCE_KIND.Tavily,
  enabled: true,
  ...FIRST_BUDGET,
  domains: [],
  language: { code: language, strict: false }
})

/** The source that a bot starts to use when its user switches on a search service it did not have. */
export const SEARCH_SERVICES: Readonly<Record<SearchServiceKind, (language: BotLanguage) => Source>> = {
  [SOURCE_KIND.GoogleNewsRss]: googleNewsSourceOf,
  [SOURCE_KIND.Tavily]: tavilySourceOf
}
