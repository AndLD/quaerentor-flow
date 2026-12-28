import { z } from 'zod'
import { destinationTokenSchema } from '../bots/secrets.js'

// The user's own Telegram bots, made by Telegram's managed bots or pasted from BotFather, and the connecting of a channel to a bot of the
// service (task 21.10). No answer holds a token.

/** How the service knows a Telegram bot: made for the user by Telegram, or a token they pasted. */
export const TELEGRAM_BOT_KIND = { Managed: 'managed', Own: 'own' } as const
export type TelegramBotKind = (typeof TELEGRAM_BOT_KIND)[keyof typeof TELEGRAM_BOT_KIND]

export const userTelegramBotSchema = z.object({
  id: z.uuid(),
  /** Without the `@` */
  username: z.string(),
  name: z.string(),
  kind: z.enum(TELEGRAM_BOT_KIND),
  /** The last four characters of the token */
  hint: z.string()
})
export type UserTelegramBot = z.infer<typeof userTelegramBotSchema>

export const userTelegramBotsSchema = z.object({
  /** The service's Telegram bot, which makes a bot by `t.me/newbot/<manager>/<username>`; absent where the service has none */
  manager: z.string().optional(),
  /** The service's Telegram bot is refused or silent now: `manager` is left out, and the user goes to a bot of their own by BotFather */
  managerDown: z.literal(true).optional(),
  /** Whether the user's Telegram account is joined (21.3): the service tells who did what by it */
  joined: z.boolean(),
  bots: z.array(userTelegramBotSchema)
})
export type UserTelegramBots = z.infer<typeof userTelegramBotsSchema>

/** The Telegram bots of the bot's owner that the bot uses, for a manager to connect a channel with besides their own: no token and no hint of one (task I-233). */
export const botTelegramBotsSchema = z.object({ bots: z.array(userTelegramBotSchema) })
export type BotTelegramBots = z.infer<typeof botTelegramBotsSchema>

export const addTelegramBotSchema = z.strictObject({ token: destinationTokenSchema.shape.token })
export type AddTelegramBot = z.infer<typeof addTelegramBotSchema>

/**
 * A connecting of a channel: it waits for the user's Telegram bot to be added somewhere, waits for the user's word on a channel that another
 * bot of theirs publishes to, is finishing after that word, is done, or ended.
 */
export const CONNECTION_STATE = {
  Waiting: 'waiting',
  Shared: 'shared',
  Confirmed: 'confirmed',
  Connected: 'connected',
  Ended: 'ended'
} as const
export type ConnectionState = (typeof CONNECTION_STATE)[keyof typeof CONNECTION_STATE]

/** Why the last thing that happened connected nothing; a waiting connection goes on after it. */
export const CONNECTION_PROBLEM = {
  NoPostRight: 'no-post-right',
  NoDeleteRight: 'no-delete-right',
  NotAdmin: 'not-admin',
  /** Another account publishes to the channel; which one is never told */
  OtherUser: 'other-user',
  /** The plan takes no more channels on this bot */
  Limit: 'limit',
  /** Telegram takes the updates of the user's bot elsewhere: a webhook or another program */
  BotBusy: 'bot-busy',
  /** Telegram refuses the user's bot's token: it was made anew or the bot was deleted */
  TokenRefused: 'token-refused',
  Unavailable: 'unavailable'
} as const
export type ConnectionProblem = (typeof CONNECTION_PROBLEM)[keyof typeof CONNECTION_PROBLEM]

export const channelConnectionSchema = z.object({
  state: z.enum(CONNECTION_STATE),
  /** The user's Telegram bot, by which the channel is connected */
  bot: z.object({ id: z.uuid(), username: z.string(), name: z.string() }),
  expiresAt: z.iso.datetime(),
  problem: z.enum(CONNECTION_PROBLEM).optional(),
  /** The channel found: its address in the bot's configuration, its title and its picture as a data URL */
  channel: z.object({ address: z.string(), title: z.string(), photo: z.string().optional() }).optional(),
  /** The other bots of the user that publish to the channel */
  sharedWith: z.array(z.string()).optional()
})
export type ChannelConnection = z.infer<typeof channelConnectionSchema>

export const channelConnectionAnswerSchema = z.object({ connection: channelConnectionSchema.optional() })
export type ChannelConnectionAnswer = z.infer<typeof channelConnectionAnswerSchema>

export const newChannelConnectionSchema = z.strictObject({ telegramBotId: z.uuid() })
export type NewChannelConnection = z.infer<typeof newChannelConnectionSchema>
