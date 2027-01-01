import { NO_RESTS, type PlanRests } from '../../src/bots/domain/plan-rests.js'
import {
  type BotConfiguration,
  type BotState,
  hasOffDigest,
  noneLive,
  type PauseReason,
  type VersionAuthor
} from '@quaerentor/contracts'
import { isDeepStrictEqual } from 'node:util'
import type { UsesChange } from '../../src/bot-versions/index.js'
import {
  type AutomaticVersion,
  BOT_FAILURE,
  type BotFailure,
  type ListedBot,
  type ScheduledBot,
  type StoredBot
} from '../../src/bots/index.js'
import type { KeptBot } from '../../src/bots/application/bot-retention.js'
import type { BotRepository } from '../../src/bots/application/bot-repository.js'

/** The store of the bots in memory, with the rules of the repository's port. */
export class MemoryBots implements BotRepository {
  readonly bots = new Map<string, StoredBot & { deleted?: boolean }>()
  /** The configurations of the versions that a save has passed. */
  private readonly passed = new Map<string, StoredBot['configuration']>()
  /** Who made each version that a save made, as `<bot>/<version>`. */
  readonly authors = new Map<string, VersionAuthor>()
  /** The versions that the service made by itself, as `<bot>/<version>`: a save over an older version holds when only these came after it. */
  readonly automatic = new Set<string>()
  /** What a save that publishes a draft does with it: false when the draft has moved on, which refuses the save. */
  dropDraft: (botId: string, revision: number) => boolean = () => true
  /** The library whose uses a change of the sources writes, as the transaction of a version does (I-207); none for a test that has no library. */
  library: { applyUses(botId: string, uses: UsesChange): Promise<void> } | undefined

  /** The changes of the sources that were made, with their authors. */
  readonly changes: { botId: string; author: VersionAuthor; uses: UsesChange }[] = []

  /** The entries of the library that each bot was given at its start (28.9), by the bot's id. */
  readonly given = new Map<string, readonly string[]>()

  create(bot: StoredBot, allowed: number, given: readonly string[] = []): Promise<boolean> {
    const used = [...this.bots.values()].filter(({ userId, deleted }) => userId === bot.userId && !deleted).length
    if (used >= allowed) return Promise.resolve(false)
    this.bots.set(bot.id, bot)
    this.given.set(bot.id, given)
    return Promise.resolve(true)
  }

  list(userId: string): Promise<ListedBot[]> {
    return Promise.resolve(
      [...this.bots.values()]
        .filter((bot) => bot.userId === userId && !bot.deleted)
        .map(({ id, name, state, version, updatedAt, configuration }) => ({
          id,
          name,
          state,
          version,
          updatedAt,
          times: configuration.schedule.times,
          timeZone: configuration.timeZone,
          live: !noneLive(configuration.destinations),
          offDigest: hasOffDigest(configuration.destinations)
        }))
    )
  }

  find(userId: string, botId: string): Promise<StoredBot | null> {
    const bot = this.bots.get(botId)
    return Promise.resolve(bot && bot.userId === userId && !bot.deleted ? bot : null)
  }

  async saveVersion(
    userId: string,
    botId: string,
    change: {
      version: number
      name?: string | undefined
      configuration: BotConfiguration
      at: Date
      author?: VersionAuthor | undefined
      draftRevision?: number | undefined
      uses?: UsesChange | undefined
    }
  ): Promise<StoredBot | BotFailure> {
    const bot = await this.find(userId, botId)
    if (bot === null) return BOT_FAILURE.NotFound
    if (!(await this.settingsUnchangedSince(botId, change.version))) return BOT_FAILURE.StaleVersion
    if (change.draftRevision !== undefined && !this.dropDraft(botId, change.draftRevision)) {
      return BOT_FAILURE.DraftStale
    }
    if (change.uses !== undefined) await this.library?.applyUses(botId, change.uses)
    // A save of what the bot has makes no version
    if (
      isDeepStrictEqual(bot.configuration, change.configuration) &&
      (change.name === undefined || change.name === bot.name)
    ) {
      return bot
    }
    const saved = {
      ...bot,
      name: change.name ?? bot.name,
      configuration: change.configuration,
      version: bot.version + 1,
      updatedAt: change.at
    }
    this.passed.set(`${botId}/${String(bot.version)}`, bot.configuration)
    this.authors.set(`${botId}/${String(saved.version)}`, change.author ?? 'user')
    this.bots.set(botId, saved)
    return saved
  }

  async rename(userId: string, botId: string, name: string, at: Date): Promise<StoredBot | null> {
    const bot = await this.find(userId, botId)
    if (bot === null) return null
    if (bot.name === name) return bot
    this.passed.set(`${botId}/${String(bot.version)}`, bot.configuration)
    const renamed = { ...bot, name, version: bot.version + 1, updatedAt: at }
    this.bots.set(botId, renamed)
    return renamed
  }

  async delete(userId: string, botId: string): Promise<boolean> {
    const bot = await this.find(userId, botId)
    if (bot !== null) this.bots.set(botId, { ...bot, deleted: true })
    return bot !== null
  }

  setState(
    userId: string | null,
    botId: string,
    change: { state: BotState; pauseReason: PauseReason | null; at: Date }
  ): Promise<StoredBot | null> {
    const bot = this.bots.get(botId)
    if (!bot || bot.deleted || (userId !== null && bot.userId !== userId)) return Promise.resolve(null)
    const changed: StoredBot = { ...bot, state: change.state, updatedAt: change.at }
    if (change.pauseReason === null) delete (changed as { pauseReason?: PauseReason }).pauseReason
    else (changed as { pauseReason?: PauseReason }).pauseReason = change.pauseReason
    this.bots.set(botId, changed)
    return Promise.resolve(changed)
  }

  setRunnerGroup(botId: string, group: string, at: Date): Promise<{ bot: StoredBot; before: string } | null> {
    const bot = this.bots.get(botId)
    if (!bot || bot.deleted) return Promise.resolve(null)
    const moved = { ...bot, runnerGroup: group, updatedAt: at }
    this.bots.set(botId, moved)
    return Promise.resolve({ bot: moved, before: bot.runnerGroup })
  }

  keptBots(): Promise<KeptBot[]> {
    return Promise.resolve(
      [...this.bots.values()].flatMap(({ id, userId, configuration: { retention } }) =>
        retention.enabled ? [{ botId: id, userId, days: retention.days }] : []
      )
    )
  }

  activeSchedules(): Promise<ScheduledBot[]> {
    return Promise.resolve(
      [...this.bots.values()]
        .filter((bot) => bot.state === 'active' && !bot.deleted)
        .map((bot) => ({
          id: bot.id,
          runnerGroup: bot.runnerGroup,
          times: bot.configuration.schedule.times,
          timeZone: bot.configuration.timeZone
        }))
    )
  }

  recordSources(): Promise<boolean> {
    return Promise.resolve(false)
  }

  async changeSources(botId: string, change: { author: VersionAuthor; uses: UsesChange }): Promise<boolean> {
    this.changes.push({ botId, author: change.author, uses: change.uses })
    await this.library?.applyUses(botId, change.uses)
    return false
  }

  /** What the service's own versions of a bot added and took away, which a test sets. */
  readonly automaticList = new Map<string, AutomaticVersion[]>()

  automaticVersions(botId: string, limit: number): Promise<AutomaticVersion[]> {
    return Promise.resolve((this.automaticList.get(botId) ?? []).slice(0, limit))
  }

  /** The versions that changed nothing of the settings (a site by hand, a name, the profile), as `<bot>/<version>`. */
  readonly notSettings = new Set<string>()

  settingsUnchangedSince(botId: string, version: number): Promise<boolean> {
    const bot = this.bots.get(botId)
    if (bot === undefined) return Promise.resolve(false)
    if (version >= bot.version) return Promise.resolve(version === bot.version)
    for (let next = version + 1; next <= bot.version; next += 1) {
      const key = `${botId}/${String(next)}`
      if (!this.automatic.has(key) && !this.notSettings.has(key)) return Promise.resolve(false)
    }
    return Promise.resolve(true)
  }

  onlyAutomaticSince(botId: string, version: number): Promise<boolean> {
    const bot = this.bots.get(botId)
    if (bot === undefined) return Promise.resolve(false)
    if (version >= bot.version) return Promise.resolve(version === bot.version)
    for (let next = version + 1; next <= bot.version; next += 1) {
      if (!this.automatic.has(`${botId}/${String(next)}`)) return Promise.resolve(false)
    }
    return Promise.resolve(true)
  }

  configurationOf(botId: string, version: number): Promise<BotConfiguration | null> {
    const bot = this.bots.get(botId)
    if (bot?.version === version) return Promise.resolve(bot.configuration)
    return Promise.resolve(this.passed.get(`${botId}/${String(version)}`) ?? null)
  }

  /** The rests a test sets for a bot with `rest` (task 17.9); none by default. */
  readonly rests = new Map<string, PlanRests>()

  restsOf(botId: string, _at: Date): Promise<PlanRests> {
    return Promise.resolve(this.rests.get(botId) ?? NO_RESTS)
  }
}
