import type { BotConfiguration } from '@quaerentor/contracts'
import type { BotFailure, StoredDraft } from './stored-bot.js'

/** The store of the drafts of the bots' settings (task 21.15): at most one for a bot, of a bot of the user that is not deleted. */
export interface BotDraftRepository {
  find(userId: string, botId: string): Promise<StoredDraft | null>
  /** Makes the draft over `version` of the bot, which must still be its newest; `draft-stale` when the bot has a draft already. */
  create(
    userId: string,
    botId: string,
    change: { readonly version: number; readonly configuration: BotConfiguration; readonly at: Date }
  ): Promise<StoredDraft | BotFailure>
  /** Saves the draft over `revision`, which must still be its newest: `draft-stale` when it has moved on or is gone. */
  replace(
    userId: string,
    botId: string,
    change: { readonly revision: number; readonly configuration: BotConfiguration; readonly at: Date }
  ): Promise<StoredDraft | BotFailure>
  /** Deletes the draft; false when the user has no such bot or the bot has none. */
  discard(userId: string, botId: string): Promise<boolean>
}
