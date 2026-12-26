import { BOT_LANGUAGE, type BotLanguage, SOURCE_KIND } from './configuration-terms.js'
import { GOOGLE_NEWS_RSS_URL, type Source } from './sources-schema.js'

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
