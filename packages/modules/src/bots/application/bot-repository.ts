import type { PlanRests } from '../domain/plan-rests.js'
import type { BotConfiguration, BotState, Limit, PauseReason, VersionAuthor } from '@quaerentor/contracts'
import type { UsesChange } from '../../bot-versions/index.js'
import type { ScheduledBot } from './bot-schedules.js'
import type { KeptBot } from './bot-retention.js'
import type { AutomaticVersion, BotFailure, ListedBot, StoredBot } from './stored-bot.js'

/** The store of the bots; every query is of one user's bots that are not deleted. */
export interface BotRepository {
  /**
   * Saves a new bot and its first version together, unless the user has `allowed` bots already (any number of them where it is unlimited) (the count and the save are one transaction
   * that holds the user's row, so that two requests at once cannot both pass); false when it was not saved. `given` are the entries of the library that the
   * service gives the bot at its start (28.9, its language's starter set): they stand in its set of the library, marked so, and in its first version.
   */
  create(bot: StoredBot, allowed: Limit, given?: readonly string[]): Promise<boolean>
  list(userId: string): Promise<ListedBot[]>
  find(userId: string, botId: string): Promise<StoredBot | null>
  /**
   * Saves the next version over `version`: it is still the newest, or every version since is the service's own (I-202). The bot keeps its name when none is
   * given. A save that changes nothing (the settings, the name or the sources beside them) makes no version, and gives the bot as it is.
   */
  saveVersion(
    userId: string,
    botId: string,
    change: {
      readonly version: number
      readonly name?: string | undefined
      readonly configuration: BotConfiguration
      readonly at: Date
      /** Who saves: the user (by default), or an admin in the user's name. */
      readonly author?: VersionAuthor
      /** The user whose save it is, for a version of `author` user: the owner or an editor (task 22.1). */
      readonly authorUserId?: string | undefined
      /** The draft this save publishes, by its revision: it is deleted in the same transaction, and the save is refused (`draft-stale`) when it has changed since. */
      readonly draftRevision?: number | undefined
      /** A change of the bot's uses of the library that goes with the save, written in its transaction, so that the version holds both (I-207). */
      readonly uses?: UsesChange | undefined
    }
  ): Promise<StoredBot | BotFailure>
  /** Changes a bot's name, as a version of its own when the name is another; nothing when the user has no such bot. */
  rename(userId: string, botId: string, name: string, at: Date, authorUserId?: string): Promise<StoredBot | null>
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
  /**
   * Makes the sources the bot's set of the library says now the sources of its newest version, as a version of their own when they differ (I-202); `into`
   * puts them into the first version of a bot that has no other. Nothing when the bot is gone or its sources are the same.
   */
  recordSources(
    botId: string,
    change: {
      readonly author: VersionAuthor
      readonly authorUserId?: string | undefined
      readonly at: Date
      readonly into?: 'first' | 'newest'
    }
  ): Promise<boolean>
  /**
   * Changes the uses of the bot's set of the library and writes the version that this makes, in one transaction under the hold of the bot's row (I-207): by
   * `author`, who made the change. False for a bot that is gone, or when no source changed.
   */
  changeSources(
    botId: string,
    change: {
      readonly author: VersionAuthor
      readonly authorUserId?: string | undefined
      readonly at: Date
      readonly uses: UsesChange
    }
  ): Promise<boolean>
  /** The newest versions that the service made by itself because the sources of the bot changed, with what each added and took away (I-202). */
  automaticVersions(botId: string, limit: number): Promise<AutomaticVersion[]>
  /** Whether what was read of a bot at `version` still holds: every version after it is the service's own or changed nothing of the settings (a site by hand, a name, the public profile), I-202. */
  settingsUnchangedSince(botId: string, version: number): Promise<boolean>
  /** Whether every version of a bot after `version` was made by the service by itself, so that what was read at `version` still holds (I-202). */
  onlyAutomaticSince(botId: string, version: number): Promise<boolean>
  /** A version of a bot's configuration, whatever was saved after it; nothing when there is no such version. */
  configurationOf(botId: string, version: number): Promise<BotConfiguration | null>
  /** The topics and fixed items the user's plan left out by `at` (task 17.9): a run that began before a shrink is not changed by it midway. */
  restsOf(botId: string, at: Date): Promise<PlanRests>
}
