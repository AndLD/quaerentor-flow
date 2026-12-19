import { BOT_LANGUAGE, type BotLanguage, type CreateBot } from '@quaerentor/contracts'
import { googleNewsSourceOf } from './default-sources'

/** The one run a day of a new bot, in its time zone. */
const FIRST_TIME = '09:00'

/** The default period of a retention that is off: the Free plan's. */
const RETENTION_DAYS = 14

const isLanguage = (language: string): language is BotLanguage => Object.values<string>(BOT_LANGUAGE).includes(language)

/** The language that a new bot of a user who reads the website in `language` writes its posts in. */
export const botLanguageOf = (language: string): BotLanguage => (isLanguage(language) ? language : BOT_LANGUAGE.English)

/**
 * The body that makes a bot from a name and one topic: a simple setup that the owner changes in the bot's own pages and that the Free plan
 * allows (one topic, no fixed item, no retention, a run a day, the keyless source of Google News in the user's language, no destination).
 * The time zone is the user's, which the API gives a bot that names none.
 */
export function newBotOf({ name, topic }: { name: string; topic: string }, language: string): CreateBot {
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
        sources: [googleNewsSourceOf(botLanguageOf(language))],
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
