import type { BotConfiguration, BotState, PauseReason } from '@quaerentor/contracts'
import type { ScheduledBot } from './bot-schedules.js'
import type { BotFailure, BotSummary, StoredBot } from './stored-bot.js'

/** The store of the bots; every query is of one user's bots that are not deleted. */
export interface BotRepository {
  /** Saves a new bot and its first version together. */
  create(bot: StoredBot): Promise<void>
  list(userId: string): Promise<BotSummary[]>
  find(userId: string, botId: string): Promise<StoredBot | null>
  /** Saves the next version over `version` only if it is still the newest. */
  saveVersion(
    userId: string,
    botId: string,
    change: {
      readonly version: number
      readonly name: string
      readonly configuration: BotConfiguration
      readonly at: Date
    }
  ): Promise<StoredBot | BotFailure>
  /** Marks a bot deleted; false when the user has no such bot. */
  delete(userId: string, botId: string, at: Date): Promise<boolean>
  /** Pauses or resumes a bot of the user, or of any user when `userId` is null (the service); nothing when there is no such bot. */
  setState(
    userId: string | null,
    botId: string,
    change: { readonly state: BotState; readonly pauseReason: PauseReason | null; readonly at: Date }
  ): Promise<StoredBot | null>
  /** The schedules of the active bots of every user. */
  activeSchedules(): Promise<ScheduledBot[]>
  /** A version of a bot's configuration, whatever was saved after it; nothing when there is no such version. */
  configurationOf(botId: string, version: number): Promise<BotConfiguration | null>
}
