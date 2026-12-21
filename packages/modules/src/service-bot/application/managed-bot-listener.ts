import type { ManagedBot } from '../domain/incoming.js'

/** What became of a managed bot Telegram told of: a new one kept for a user, a known one's token read anew, or nothing done. */
export type ManagedBotOutcome = 'made' | 'updated' | 'ignored'

/** Keeps the Telegram bots that the service's bot manages (21.10). */
export interface ManagedBotListener {
  made(telegramUserId: string, bot: ManagedBot): Promise<ManagedBotOutcome>
}
