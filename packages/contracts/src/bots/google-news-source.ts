import { BOT_LANGUAGE, type BotLanguage, SOURCE_KIND } from './configuration-terms.js'
import { BING_NEWS_RSS_URL, GOOGLE_NEWS_RSS_URL, type Source } from './sources-schema.js'

/** The edition of Google News that each language reads (the product's bots, Language). */
const EDITION: Readonly<Record<BotLanguage, { hl: string; gl: string; ceid: string }>> = {
  [BOT_LANGUAGE.Ukrainian]: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
  [BOT_LANGUAGE.English]: { hl: 'en', gl: 'US', ceid: 'US:en' },
  // The edition of Ukraine in Russian (I-92); the outlets of Russia it lists are left to I-94
  [BOT_LANGUAGE.Russian]: { hl: 'ru', gl: 'UA', ceid: 'UA:ru' },
  // Each of the three below reads the edition of the country the language is of (task 26.6): France, Germany and Poland, where the most people
  // and the outlets of it are; the editions of Belgium, Switzerland, Austria and Canada are not read
  [BOT_LANGUAGE.French]: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  [BOT_LANGUAGE.German]: { hl: 'de', gl: 'DE', ceid: 'DE:de' },
  [BOT_LANGUAGE.Polish]: { hl: 'pl', gl: 'PL', ceid: 'PL:pl' }
}

/** What one search of a new source may bring to the selection, and how many searches a run makes of it: the first query's. */
export const FIRST_SEARCH_BUDGET = { maxCandidates: 30, searchesPerRun: 1 } as const

/** The keyless source of Google News, in the edition of a language: the one search that a new bot starts with, in the cabinet and in a copy of a public bot. */
export const googleNewsSourceOf = (language: BotLanguage): Source => ({
  id: 'google-news',
  kind: SOURCE_KIND.GoogleNewsRss,
  enabled: true,
  ...FIRST_SEARCH_BUDGET,
  edition: EDITION[language],
  url: GOOGLE_NEWS_RSS_URL,
  requestSpacingMs: 2000
})

/**
 * The market of Bing News that each language reads (28.6), found by a search of each against the real feed: Bing has the markets `uk-UA` and `ru-UA` (Russian in
 * Ukraine, as the edition of Google News is), and the country of each of the other four, as the editions of Google News are.
 */
const MARKET: Readonly<Record<BotLanguage, string>> = {
  [BOT_LANGUAGE.Ukrainian]: 'uk-UA',
  [BOT_LANGUAGE.English]: 'en-US',
  [BOT_LANGUAGE.Russian]: 'ru-UA',
  [BOT_LANGUAGE.French]: 'fr-FR',
  [BOT_LANGUAGE.German]: 'de-DE',
  [BOT_LANGUAGE.Polish]: 'pl-PL'
}

/** The market of Bing News of a language of the posts. */
export const bingMarketOf = (language: BotLanguage): string => MARKET[language]

/** The keyless source of Bing News, in the market of a language: what a bot gets when its user switches the source on (it is off in every bot until then). */
export const bingNewsSourceOf = (language: BotLanguage): Source => ({
  id: 'bing-news',
  kind: SOURCE_KIND.BingNewsRss,
  enabled: true,
  ...FIRST_SEARCH_BUDGET,
  market: MARKET[language],
  url: BING_NEWS_RSS_URL
})

/** Which of the search services that need no key a new bot has on: the pair that an admin chose (28.7). */
export interface StartingSearch {
  readonly googleNews: boolean
  readonly bingNews: boolean
}

/**
 * The search services of a new bot, in the language of its posts: both stand in its card of sources, in the order of the product, and each is on or off as the
 * admin's choice says (a copy of a public bot does not come here; it keeps the sources of the bot it copies).
 */
export const startingSearchSourcesOf = (language: BotLanguage, start: StartingSearch): Source[] => [
  { ...googleNewsSourceOf(language), enabled: start.googleNews },
  { ...bingNewsSourceOf(language), enabled: start.bingNews }
]
