import { BOT_LANGUAGE, type BotLanguage, type CreateBot, GOOGLE_NEWS_RSS_URL, SOURCE_KIND } from '@quaerentor/contracts'

/** The edition of Google News that each language reads (the product's bots, Language). */
const EDITION: Readonly<Record<BotLanguage, { hl: string; gl: string; ceid: string }>> = {
  [BOT_LANGUAGE.Ukrainian]: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
  [BOT_LANGUAGE.English]: { hl: 'en', gl: 'US', ceid: 'US:en' }
}

/** The one run a day of a new bot, in its time zone. */
const FIRST_TIME = '09:00'

/** The default period of a retention that is off: the Free plan's. */
const RETENTION_DAYS = 14

const isLanguage = (language: string): language is BotLanguage => Object.values<string>(BOT_LANGUAGE).includes(language)

/**
 * The body that makes a bot from a name and one topic: a simple setup that the owner changes in the bot's own pages and that the Free plan
 * allows (one topic, no fixed item, no retention, a run a day, the keyless source of Google News in the user's language, no destination).
 * The time zone is the user's, which the API gives a bot that names none.
 */
export function newBotOf({ name, topic }: { name: string; topic: string }, language: string): CreateBot {
  const edition = EDITION[isLanguage(language) ? language : BOT_LANGUAGE.English]
  const id = 'topic'
  return {
    name,
    configuration: {
      description: topic,
      topics: [{ id, name: topic, parts: [], fixedItems: [] }],
      include: [{ topicId: id, words: [topic], queries: [topic] }],
      exclude: [],
      languageNotes: [],
      sources: {
        sources: [
          {
            id: 'google-news',
            kind: SOURCE_KIND.GoogleNewsRss,
            enabled: true,
            maxCandidates: 30,
            searchesPerRun: 1,
            edition,
            url: GOOGLE_NEWS_RSS_URL,
            requestSpacingMs: 2000
          }
        ],
        blocked: [],
        outlets: { minKeptRuns: 3, maxAdded: 30, findFeeds: true, neverAdd: [] }
      },
      schedule: { times: [FIRST_TIME] },
      lookBackHours: 24,
      itemLimit: 30,
      retention: { enabled: false, days: RETENTION_DAYS },
      destinations: []
    }
  }
}
