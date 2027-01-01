import { z } from 'zod'
import { NETWORK } from './configuration-terms.js'
import {
  botConfigurationSchema,
  destinationSchema,
  isInOfferedLanguage,
  LANGUAGE_NOT_OFFERED,
  newBotConfigurationSchema
} from './bot-configuration.js'
import { destinationTokenSchema, destinationTokenStatusSchema } from './secrets.js'

/** Whether a bot runs on its schedule. */
export const BOT_STATE = { Active: 'active', Paused: 'paused' } as const
export type BotState = (typeof BOT_STATE)[keyof typeof BOT_STATE]

/** Who paused a bot: its user, the service after its scheduled runs kept failing (the product's bots, The runs), an admin by blocking the user (task 13.3), or the service when the user left the private chat that the digest of a bot with no other destination goes to (task 21.13). */
/** `handover`: the bot was handed over to another user, who gives their own tokens and keys and resumes it (task 22.6). */
export const PAUSE_REASON = {
  User: 'user',
  Failures: 'failures',
  Blocked: 'blocked',
  NoChat: 'no_chat',
  Handover: 'handover',
  /** The service paused it when the user's plan shrank and it was not among the bots the plan allows; it comes back when the plan allows it (task 17.9). */
  Plan: 'plan'
} as const
export type PauseReason = (typeof PAUSE_REASON)[keyof typeof PAUSE_REASON]

const botName = z.string().trim().min(1, 'must not be empty').max(100, 'must be at most 100 characters')

/** The version of a bot's configuration that a save replaces: a save of an older one is refused (record 0002, rule 4). */
const version = z.number().int('must be a whole number').positive('must be more than 0')

export const createBotSchema = z.strictObject({
  name: botName,
  configuration: newBotConfigurationSchema.refine(isInOfferedLanguage, LANGUAGE_NOT_OFFERED)
})

/** A save of a bot's configuration; one that gives no name keeps the bot's, so that an editor never undoes a rename made meanwhile. */
export const updateBotSchema = z.strictObject({
  name: botName.optional(),
  version,
  configuration: botConfigurationSchema.refine(isInOfferedLanguage, LANGUAGE_NOT_OFFERED)
})

/** A channel added to a bot with the token of its Telegram bot, over the version of the configuration that it was added to. */
export const addDestinationSchema = z.strictObject({
  version,
  token: destinationTokenSchema.shape.token,
  // A channel alone has a token of a bot: the digest is added with the bot's settings
  destination: destinationSchema.refine(({ network }) => network === NETWORK.Telegram, {
    path: ['network'],
    error: 'the digest takes no token'
  })
})

/** A new name of a bot, or the name of its copy. */
export const botNameSchema = z.strictObject({ name: botName })

const botSummaryShape = {
  id: z.uuid(),
  name: z.string(),
  state: z.enum(BOT_STATE),
  pauseReason: z.enum(PAUSE_REASON).optional(),
  version: z.number().int(),
  updatedAt: z.iso.datetime(),
  /** The time of the next scheduled run, in its time zone's schedule; none for a paused bot. */
  nextRunAt: z.iso.datetime().optional()
}

export const botSchema = z.object({
  ...botSummaryShape,
  createdAt: z.iso.datetime(),
  configuration: botConfigurationSchema,
  /** The destinations whose token is set, never the token. */
  tokens: z.array(destinationTokenStatusSchema)
})

/** A bot of the list; `unreadable` is set for one whose stored settings this version cannot read (I-179): it has no next run, and its page cannot be opened. */
const listedBotSchema = z.object({ ...botSummaryShape, unreadable: z.literal(true).optional() })

export const botListSchema = z.object({ bots: z.array(listedBotSchema) })

/** The answer of a deletion. */
export const deletedSchema = z.object({ deleted: z.literal(true) })

export type CreateBot = z.infer<typeof createBotSchema>
export type BotName = z.infer<typeof botNameSchema>
export type UpdateBot = z.infer<typeof updateBotSchema>
export type AddDestination = z.infer<typeof addDestinationSchema>
export type Bot = z.infer<typeof botSchema>
export type BotList = z.infer<typeof botListSchema>
