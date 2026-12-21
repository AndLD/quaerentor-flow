import type { ManagedBot } from '../domain/incoming.js'

/** What became of a managed bot Telegram told of: its token kept for a user of the service, or nothing done. */
export type ManagedBotOutcome = 'kept' | 'ignored'

/** Keeps the Telegram bots that the service's bot manages (21.10). */
export interface ManagedBotListener {
  made(telegramUserId: string, bot: ManagedBot): Promise<ManagedBotOutcome>
}
