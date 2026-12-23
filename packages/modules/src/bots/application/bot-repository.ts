import type { BotConfiguration, BotState, Limit, PauseReason } from '@quaerentor/contracts'
import type { ScheduledBot } from './bot-schedules.js'
import type { KeptBot } from './bot-retention.js'
import type { BotFailure, ListedBot, StoredBot } from './stored-bot.js'

/** The store of the bots; every query is of one user's bots that are not deleted. */
export interface BotRepository {
  /**
   * Saves a new bot and its first version together, unless the user has `allowed` bots already (any number of them where it is unlimited) (the count and the save are one transaction
   * that holds the user's row, so that two requests at once cannot both pass); false when it was not saved.
   */
  create(bot: StoredBot, allowed: Limit): Promise<boolean>
  list(userId: string): Promise<ListedBot[]>
  find(userId: string, botId: string): Promise<StoredBot | null>
  /** Saves the next version over `version` only if it is still the newest; the bot keeps its name when none is given. */
  saveVersion(
    userId: string,
    botId: string,
    change: {
      readonly version: number
      readonly name?: string | undefined
      readonly configuration: BotConfiguration
      readonly at: Date
      /** The draft this save publishes, by its revision: it is deleted in the same transaction, and the save is refused (`draft-stale`) when it has changed since. */
      readonly draftRevision?: number | undefined
    }
  ): Promise<StoredBot | BotFailure>
  /** Changes a bot's name only, whatever its version; nothing when the user has no such bot. */
  rename(userId: string, botId: string, name: string, at: Date): Promise<StoredBot | null>
  /** Marks a bot deleted; false when the user has no such bot. */
  delete(userId: string, botId: string, at: Date): Promise<boolean>
  /** Pauses or resumes a bot of the user, or of any user when `userId` is null (the service); nothing when there is no such bot. */
  setState(
    userId: string | null,
    botId: string,
    change: { readonly state: BotState; readonly pauseReason: PauseReason | null; readonly at: Date }
  ): Promise<StoredBot | null>
  /** Moves a bot of any user to a runner group, and tells the group it was in; nothing when there is no such bot. */
  setRunnerGroup(
    botId: string,
    group: string,
    at: Date
  ): Promise<{ readonly bot: StoredBot; readonly before: string } | null>
  /** The bots of every user whose newest configuration deletes its posts after a time, a deleted bot's included. */
  keptBots(): Promise<KeptBot[]>
  /** The schedules of the active bots of every user. */
  activeSchedules(): Promise<ScheduledBot[]>
  /** A version of a bot's configuration, whatever was saved after it; nothing when there is no such version. */
  configurationOf(botId: string, version: number): Promise<BotConfiguration | null>
}
