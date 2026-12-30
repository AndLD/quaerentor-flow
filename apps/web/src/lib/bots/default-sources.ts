import {
  bingNewsSourceOf,
  type BotLanguage,
  FIRST_SEARCH_BUDGET,
  googleNewsSourceOf,
  type Source,
  SOURCE_KIND
} from '@quaerentor/contracts'

export { bingNewsSourceOf, googleNewsSourceOf }

/** The kinds of sources that search by a bot's queries, which every bot may use; the feeds come from the library (12.15). */
export type SearchServiceKind =
  | typeof SOURCE_KIND.GoogleNewsRss
  | typeof SOURCE_KIND.BingNewsRss
  | typeof SOURCE_KIND.Tavily

/** The web search of Tavily, which prefers the results in a language and needs its user's key. */
const tavilySourceOf = (language: BotLanguage): Source => ({
  id: 'tavily',
  kind: SOURCE_KIND.Tavily,
  enabled: true,
  ...FIRST_SEARCH_BUDGET,
  domains: [],
  language: { code: language, strict: false }
})

/** The source that a bot starts to use when its user switches on a search service it did not have. */
export const SEARCH_SERVICES: Readonly<Record<SearchServiceKind, (language: BotLanguage) => Source>> = {
  [SOURCE_KIND.GoogleNewsRss]: googleNewsSourceOf,
  [SOURCE_KIND.BingNewsRss]: bingNewsSourceOf,
  [SOURCE_KIND.Tavily]: tavilySourceOf
}
