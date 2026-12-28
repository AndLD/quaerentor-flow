import { z } from 'zod'

// The secrets a user saves (record 0008): a bot's Telegram token per destination and the user's own keys of the search and the model. The
// API takes them, checks them, keeps them encrypted and answers only whether one is set and its masked hint; it never returns one.

/** The providers whose keys a user saves for their bots' runs (Q10). */
export const API_KEY_PROVIDER = { Tavily: 'tavily', Gemini: 'gemini' } as const
export type ApiKeyProvider = (typeof API_KEY_PROVIDER)[keyof typeof API_KEY_PROVIDER]

/** What the last request with a key told of it: its check at the save, then the runs that use it. */
export const API_KEY_STATE = {
  /** A key saved before keys were checked, which no run has used yet. */
  Unchecked: 'unchecked',
  Valid: 'valid',
  /** The provider refuses the key. */
  Invalid: 'invalid',
  /** The key is the provider's, and its quota is used up. */
  QuotaUsedUp: 'quota_used_up'
} as const
export type ApiKeyState = (typeof API_KEY_STATE)[keyof typeof API_KEY_STATE]

/** A key goes into a header of a request: visible ASCII with no space. */
const KEY_CHARACTERS = /^[\x21-\x7e]+$/

/** A Telegram bot's token: its id, a colon and its key. */
const TELEGRAM_TOKEN = /^\d{5,}:[A-Za-z0-9_-]{30,}$/

export const destinationTokenSchema = z.strictObject({
  token: z.string().trim().regex(TELEGRAM_TOKEN, 'must be a Telegram bot token, as @BotFather gives it')
})

export const apiKeySchema = z.strictObject({
  key: z
    .string()
    .trim()
    .min(16, 'must be at least 16 characters')
    .max(500, 'must be at most 500 characters')
    .regex(KEY_CHARACTERS, 'must be the key as the provider shows it, with no space')
})

const hint = z.string()

/** A destination whose token is set, with its hint; a destination missing from the list has none. */
export const destinationTokenStatusSchema = z.object({ destinationId: z.string(), hint, updatedAt: z.iso.datetime() })

export const apiKeyStatusSchema = z.object({
  provider: z.enum(API_KEY_PROVIDER),
  hint,
  state: z.enum(API_KEY_STATE),
  updatedAt: z.iso.datetime()
})

export const apiKeyListSchema = z.object({
  keys: z.array(apiKeyStatusSchema),
  /** An admin put the user's bots on the service's keys (task 13.21): the keys listed stay saved and are not used, and none is asked for. */
  serviceKeys: z.boolean()
})

/**
 * A bot's own keys, by their hints, and for which providers its owner's account has a key that the bot uses while it has none of its own: the providers only, never a
 * hint of it, so that a manager of the bot sees that the bot uses one (task I-233).
 */
export const botApiKeyListSchema = apiKeyListSchema.extend({ accountProviders: z.array(z.enum(API_KEY_PROVIDER)) })

/** The bots of the user that have a key of their own, and for which providers: the account's page says which bots do not use its key (I-188). */
export const botsWithOwnKeysSchema = z.object({
  bots: z.array(z.object({ botId: z.string(), name: z.string(), providers: z.array(z.enum(API_KEY_PROVIDER)) }))
})

export type DestinationToken = z.infer<typeof destinationTokenSchema>
export type DestinationTokenStatus = z.infer<typeof destinationTokenStatusSchema>
export type ApiKey = z.infer<typeof apiKeySchema>
export type ApiKeyStatus = z.infer<typeof apiKeyStatusSchema>
export type ApiKeyList = z.infer<typeof apiKeyListSchema>
export type BotApiKeyList = z.infer<typeof botApiKeyListSchema>
export type BotsWithOwnKeys = z.infer<typeof botsWithOwnKeysSchema>
