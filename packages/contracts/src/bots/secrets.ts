import { z } from 'zod'

// The secrets a user saves (record 0008): a bot's Telegram token per destination and the user's own keys of the search and the model. The
// API takes them, checks them, keeps them encrypted and answers only whether one is set and its masked hint; it never returns one.

/** The providers whose keys a user saves for their bots' runs (Q10). */
export const API_KEY_PROVIDER = { Tavily: 'tavily', Gemini: 'gemini' } as const
export type ApiKeyProvider = (typeof API_KEY_PROVIDER)[keyof typeof API_KEY_PROVIDER]

/** A Telegram bot's token: its id, a colon and its key. */
const TELEGRAM_TOKEN = /^\d{5,}:[A-Za-z0-9_-]{30,}$/

export const destinationTokenSchema = z.strictObject({
  token: z.string().trim().regex(TELEGRAM_TOKEN, 'must be a Telegram bot token, as @BotFather gives it')
})

export const apiKeySchema = z.strictObject({
  key: z.string().trim().min(16, 'must be at least 16 characters').max(500, 'must be at most 500 characters')
})

const hint = z.string()

/** A destination whose token is set, with its hint; a destination missing from the list has none. */
export const destinationTokenStatusSchema = z.object({ destinationId: z.string(), hint, updatedAt: z.iso.datetime() })

export const apiKeyStatusSchema = z.object({ provider: z.enum(API_KEY_PROVIDER), hint, updatedAt: z.iso.datetime() })

export const apiKeyListSchema = z.object({ keys: z.array(apiKeyStatusSchema) })

export type DestinationToken = z.infer<typeof destinationTokenSchema>
export type DestinationTokenStatus = z.infer<typeof destinationTokenStatusSchema>
export type ApiKey = z.infer<typeof apiKeySchema>
export type ApiKeyStatus = z.infer<typeof apiKeyStatusSchema>
export type ApiKeyList = z.infer<typeof apiKeyListSchema>
