import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { TOPIC_REFUSAL_KIND } from '../test-mode/test-mode.js'
import {
  BOT_LANGUAGE,
  MAX_LOOK_BACK_HOURS,
  MAX_QUERIES_OF_A_TOPIC,
  MAX_SEARCH_QUERY_LENGTH
} from './configuration-terms.js'
import { SENTENCE_LENGTH } from '../plans/limits.js'
import { offeredLanguageSchema } from './languages.js'

// A bot set up from one sentence of its user (task 21.9): the model turns the sentence into a proposal that the user sees and changes before
// the bot is made. The sentence is data: the answer is read by these schemas alone and can set nothing but their fields.

/**
 * The shortest sentence that is taken, and the longest that the contract holds for anyone. How long a sentence a user may send is a limit of their
 * plan (`sentenceLength`, I-227), checked by the API against the user's own limit.
 */
export const IDEA_SENTENCE = { min: SENTENCE_LENGTH.min, max: SENTENCE_LENGTH.max } as const

/** The longest name of a bot or of a topic, and the longest description, that a proposal holds. */
export const IDEA_NAME_MAX = 100
export const IDEA_DESCRIPTION_MAX = 2000

/** What has become of an idea: the model is asked, or what its answer came to. */
export const IDEA_STATE = {
  Thinking: 'thinking',
  /** A proposal to look at. */
  Ready: 'ready',
  /** The sentence names nothing to follow: a question back, with examples. */
  Question: 'question',
  /** The sentence is in a language that no bot writes in: the page asks which of the bot's languages the posts are to be in. */
  Language: 'language',
  /** A topic that the service does not serve (21.16). */
  Refused: 'refused',
  /** No answer came; the form with a name and a topic is there. */
  Failed: 'failed'
} as const
export type IdeaState = (typeof IDEA_STATE)[keyof typeof IDEA_STATE]

const name = z.string().trim().min(1).max(IDEA_NAME_MAX)
const words = z.array(z.string().trim().min(1).max(IDEA_NAME_MAX)).min(1)

export const botProposalSchema = z.object({
  name,
  description: z.string().trim().min(1).max(IDEA_DESCRIPTION_MAX),
  language: z.enum(BOT_LANGUAGE),
  lookBackHours: z.number().int().positive().max(MAX_LOOK_BACK_HOURS),
  topics: z
    .array(
      z.object({
        name,
        icon: z.string().trim().max(8).optional(),
        queries: z.array(z.string().trim().min(1).max(MAX_SEARCH_QUERY_LENGTH)).min(1).max(MAX_QUERIES_OF_A_TOPIC),
        words
      })
    )
    .min(1),
  exclude: z.array(z.object({ group: name, words })),
  /** The sentence was wider than one bot holds, or of several unlike subjects, and a narrower one is proposed. */
  narrowed: z.boolean(),
  /** The news alone rarely answer it, so a test run searches the web too (task 21.8). */
  web: z.boolean(),
  /** What the bot cannot do well for this sentence, and what it can do instead; empty where there is nothing to warn of. */
  caveat: z.string().trim().max(IDEA_DESCRIPTION_MAX)
})
export type BotProposal = z.infer<typeof botProposalSchema>

export const createBotIdeaSchema = z.strictObject({
  sentence: z.string().trim().min(IDEA_SENTENCE.min).max(IDEA_SENTENCE.max),
  /** The language of the posts, where the user chose it. */
  language: offeredLanguageSchema.optional(),
  /** The time zone of the browser, checked with the account's where the service's key is spent. */
  timeZone: z.string().min(1).max(64)
})
export type CreateBotIdea = z.infer<typeof createBotIdeaSchema>

export const botIdeaSchema = z.object({
  id: z.uuid(),
  state: z.enum(IDEA_STATE),
  /** The user's sentence, as it was sent. */
  sentence: z.string(),
  proposal: botProposalSchema.optional(),
  /** The question back and examples of what to write instead. */
  question: z.object({ text: z.string(), examples: z.array(z.string()) }).optional(),
  refusal: z.object({ kind: z.enum(TOPIC_REFUSAL_KIND), topic: z.string() }).optional()
})
export type BotIdea = z.infer<typeof botIdeaSchema>

/** The hourly deletion of the ideas older than a day, whose sentences are kept no longer. */
export const BOT_IDEA_TASK = { Prune: 'prune' } as const

/** A job of the queue of ideas, which every runner consumes: an idea to ask the model about, or the hourly deletion. */
export const botIdeaJobSchema = z.union([
  z.strictObject({ ideaId: z.uuid() }),
  z.strictObject({ task: z.enum(BOT_IDEA_TASK) })
])
export type BotIdeaJob = z.infer<typeof botIdeaJobSchema>

export const botIdeaQueue: QueueDefinition<BotIdeaJob> = {
  name: 'bot-ideas',
  parse: (value) => botIdeaJobSchema.parse(value)
}
