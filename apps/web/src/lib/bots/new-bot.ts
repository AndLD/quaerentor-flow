import {
  BOT_LANGUAGE,
  type BotLanguage,
  type BotProposal,
  type CreateBot,
  DEFAULT_REVIEW_RULES
} from '@quaerentor/contracts'

/** The default period of a retention that is off: the Free plan's. */
const RETENTION_DAYS = 14

const isLanguage = (language: string): language is BotLanguage => Object.values<string>(BOT_LANGUAGE).includes(language)

/** The language that a new bot of a user who reads the website in `language` writes its posts in. */
export const botLanguageOf = (language: string): BotLanguage => (isLanguage(language) ? language : BOT_LANGUAGE.English)

/** What a user asks in the making of a bot about sites to keep out (I-94): the media of Russia, and sites by hand, a domain or a whole ending. */
export interface Blocking {
  readonly leaveOutRussia: boolean
  readonly blocked: readonly string[]
}

/** Nothing kept out: what a bot is made with unless its user asks. */
export const NOT_BLOCKING: Blocking = { leaveOutRussia: false, blocked: [] }

/**
 * What a new bot gets beside its subject: a setup that the owner changes in the bot's own pages and that the Free plan allows (no fixed item,
 * no retention, no review before publishing, no destination). The time zone is the user's and the schedule the service's default, which
 * the API gives a bot that names none; so are its search services (28.7): it names no source, and the server gives it the ones that an admin chose, in the language of its posts.
 */
const setupOf = (
  blocking: Blocking
): Pick<
  CreateBot['configuration'],
  | 'tags'
  | 'languageNotes'
  | 'sources'
  | 'itemLimit'
  | 'retention'
  | 'reviewBeforePublishing'
  | 'reviewRules'
  | 'destinations'
> => ({
  tags: [],
  languageNotes: [],
  sources: {
    sources: [],
    blocked: [...blocking.blocked],
    leaveOutRussia: blocking.leaveOutRussia,
    outlets: { minKeptRuns: 3, maxAdded: 30, findFeeds: true, addByItself: true, neverAdd: [] }
  },
  itemLimit: 30,
  retention: { enabled: false, days: RETENTION_DAYS },
  reviewBeforePublishing: false,
  reviewRules: DEFAULT_REVIEW_RULES,
  destinations: []
})

/** The body that makes a bot from a name and one topic: its language is its user's, and the server gives it its sources in that language. */
export function newBotOf(
  { name, topic }: { name: string; topic: string },
  blocking: Blocking = NOT_BLOCKING
): CreateBot {
  const id = 'topic'
  return {
    name,
    configuration: {
      ...setupOf(blocking),
      description: topic,
      topics: [{ id, name: topic, parts: [], fixedItems: [] }],
      include: [{ topicId: id, words: [topic], queries: [topic] }],
      exclude: [],
      lookBackHours: 24
    }
  }
}

/** The body that makes a bot from a proposal of the model, as its user left it (task 21.9). */
export function botOfProposal(
  { name, description, language, lookBackHours, topics, exclude }: BotProposal,
  blocking: Blocking = NOT_BLOCKING
): CreateBot {
  const placed = topics.map((topic, index) => ({ ...topic, id: `topic-${String(index + 1)}` }))
  return {
    name,
    configuration: {
      ...setupOf(blocking),
      language,
      description,
      topics: placed.map(({ id, name: title, icon }) => ({
        id,
        name: title,
        ...(icon !== undefined && icon !== '' && { icon }),
        parts: [],
        fixedItems: []
      })),
      include: placed.map(({ id, words, queries }) => ({ topicId: id, words, queries })),
      exclude,
      lookBackHours
    }
  }
}
