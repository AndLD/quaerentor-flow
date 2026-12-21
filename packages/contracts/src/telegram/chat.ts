import { z } from 'zod'

// The private chat of a user with the service's Telegram bot (record 0013).

/** What became of the newest link a user asked for: it waits for Start, or the chat that pressed it belongs to another account. */
export const TELEGRAM_LINK_STATE = { Waiting: 'waiting', Taken: 'taken' } as const
export type TelegramLinkState = (typeof TELEGRAM_LINK_STATE)[keyof typeof TELEGRAM_LINK_STATE]

export const telegramChatSchema = z.object({
  /** Whether the service has a Telegram bot to join */
  available: z.boolean(),
  /** The chat that is joined, by the name Telegram gives its person */
  chat: z.object({ name: z.string(), joinedAt: z.iso.datetime() }).optional(),
  /** The newest link, until it ends */
  link: z.object({ state: z.enum(TELEGRAM_LINK_STATE), expiresAt: z.iso.datetime() }).optional()
})
export type TelegramChat = z.infer<typeof telegramChatSchema>

export const newTelegramLinkSchema = z.object({
  /** The user confirms that a chat joined to another account moves here */
  move: z.boolean().optional()
})
export type NewTelegramLink = z.infer<typeof newTelegramLinkSchema>

export const telegramLinkSchema = z.object({ url: z.url(), expiresAt: z.iso.datetime() })
export type TelegramLink = z.infer<typeof telegramLinkSchema>
