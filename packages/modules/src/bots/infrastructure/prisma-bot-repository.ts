import type { PlanRests } from '../domain/plan-rests.js'
import {
  type Limit,
  BOT_STATE,
  hasOffDigest,
  noneLive,
  PAUSE_REASON,
  type BotConfiguration,
  type BotState,
  type PauseReason,
  sourcesChangeSchema,
  tagKeyOf,
  VERSION_AUTHOR,
  type VersionAuthor
} from '@quaerentor/contracts'
import { isDeepStrictEqual } from 'node:util'
import { DEFAULT_RUNNER_GROUP } from '@quaerentor/kernel'
import { reached } from '../../plans/index.js'
import type { Database } from '../../database/index.js'
import type { BotRepository } from '../application/bot-repository.js'
import type { KeptBot } from '../application/bot-retention.js'
import type { ScheduledBot } from '../application/bot-schedules.js'
import {
  type AutomaticVersion,
  BOT_FAILURE,
  type BotFailure,
  type BotSummary,
  type ListedBot,
  type StoredBot
} from '../application/stored-bot.js'
import {
  appendVersion,
  applyUses,
  changeSources,
  holdBot,
  onlyAutomaticSince,
  reconcileSources,
  settingsUnchangedSince,
  type UsesChange
} from '../../bot-versions/index.js'
import {
  readSettings,
  readSettingsOrSkip,
  type SettingsReadings,
  UNWATCHED_SETTINGS
} from '../application/settings-readings.js'

interface BotRow {
  readonly id: string
  readonly userId: string
  readonly name: string
  readonly state: string
  readonly pauseReason: string | null
  readonly runnerGroup: string
  readonly version: number
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** The tags of a configuration as the store keeps them for the bots library to find by: in lower case, each once. */
const tagKeysOf = (configuration: BotConfiguration): string[] => [...new Set(configuration.tags.map(tagKeyOf))]

/** A value as the store gives it back: what a round trip through JSON does to it, so that a stored and a fresh one compare. */
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

const stateOf = (state: string): BotState => (state === BOT_STATE.Paused ? BOT_STATE.Paused : BOT_STATE.Active)

const pauseReasonOf = (reason: string | null): PauseReason | undefined =>
  Object.values(PAUSE_REASON).find((known) => known === reason)

const summaryOf = ({ id, name, state, pauseReason, version, updatedAt }: BotRow): BotSummary => {
  const reason = pauseReasonOf(pauseReason)
  return { id, name, state: stateOf(state), ...(reason && { pauseReason: reason }), version, updatedAt }
}

interface SecretRow {
  readonly destinationId: string
  readonly hint: string
  readonly updatedAt: Date
}

/** The hints of the tokens set: the record of a token never leaves the store through this repository. */
const TOKEN_STATUS = { destinationId: true, hint: true, updatedAt: true } as const

/** The bot of a row with its configuration, which was read through its schema (I-179), so that a run never takes a shape the API would refuse. */
const storedBotOf = (row: BotRow, configuration: BotConfiguration, secrets: readonly SecretRow[]): StoredBot => ({
  ...summaryOf(row),
  userId: row.userId,
  runnerGroup: row.runnerGroup,
  createdAt: row.createdAt,
  configuration,
  tokens: secrets.map(({ destinationId, hint, updatedAt }) => ({ destinationId, hint, updatedAt }))
})

export class PrismaBotRepository implements BotRepository {
  constructor(
    private readonly database: Database,
    private readonly readings: SettingsReadings = UNWATCHED_SETTINGS
  ) {}

  async create(bot: StoredBot, allowed: Limit, given: readonly string[] = []): Promise<boolean> {
    // A new bot is active: a pause comes later, by `setState`
    const { id, userId, name, state, runnerGroup, version, configuration, createdAt, updatedAt } = bot
    return this.database.$transaction(async (transaction) => {
      // Record 0002, rule 1: the user's row first; it is held for the count and the save
      await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
      if (reached(await transaction.bot.count({ where: { userId, deletedAt: null } }), allowed)) return false
      await transaction.bot.create({
        data: {
          id,
          userId,
          name,
          state,
          runnerGroup,
          version,
          createdAt,
          updatedAt,
          tagKeys: tagKeysOf(configuration),
          language: configuration.language
        }
      })
      await transaction.botVersion.create({
        data: { botId: id, version, configuration, createdAt, authorUserId: userId }
      })
      if (given.length > 0) {
        // The starter set of the bot's language (28.9): no choice of its user, so each use is marked, and the sites of it are in the first version
        // An entry that is gone since the set was read is skipped, so the bot is made all the same
        await transaction.$executeRaw`
          insert into library_uses (entry_id, bot_id, starter, created_at)
          select e.id, ${id}::uuid, true, ${createdAt} from library_entries e where e.id = any(${[...given]}::uuid[])
          on conflict do nothing`
        await reconcileSources(transaction, id, {
          author: VERSION_AUTHOR.User,
          authorUserId: userId,
          at: createdAt,
          into: 'first'
        })
      }
      return true
    })
  }

  async list(userId: string): Promise<ListedBot[]> {
    const rows = await this.database.bot.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      // The newest version is the bot's own: its schedule is what the list's next runs are read from
      include: { versions: { orderBy: { version: 'desc' }, take: 1, select: { configuration: true } } }
    })
    const listed: ListedBot[] = []
    for (const row of rows) {
      for (const { configuration } of row.versions) {
        const read = await readSettingsOrSkip(this.readings, row.id, configuration)
        listed.push(
          read === null
            ? { ...summaryOf(row), unreadable: true }
            : {
                ...summaryOf(row),
                times: read.schedule.times,
                timeZone: read.timeZone,
                live: !noneLive(read.destinations),
                offDigest: hasOffDigest(read.destinations)
              }
        )
      }
    }
    return listed
  }

  async find(userId: string, botId: string): Promise<StoredBot | null> {
    const row = await this.database.bot.findFirst({
      where: { id: botId, userId, deletedAt: null },
      include: { secrets: { select: TOKEN_STATUS, orderBy: { destinationId: 'asc' } } }
    })
    if (row === null) return null
    const version = await this.database.botVersion.findUniqueOrThrow({
      where: { botId_version: { botId, version: row.version } }
    })
    return storedBotOf(row, await readSettings(this.readings, botId, version.configuration), row.secrets)
  }

  async saveVersion(
    userId: string,
    botId: string,
    change: {
      readonly version: number
      readonly name?: string | undefined
      readonly configuration: BotConfiguration
      readonly at: Date
      readonly author?: VersionAuthor
      readonly authorUserId?: string | undefined
      readonly draftRevision?: number | undefined
      readonly uses?: UsesChange | undefined
    }
  ): Promise<StoredBot | BotFailure> {
    return this.database.$transaction(async (transaction) => {
      if (change.draftRevision !== undefined) {
        // Publishing a draft: its row is held first, so that a draft saved or discarded meanwhile refuses the save before anything is written
        const [held] = await transaction.$queryRaw<{ revision: number }[]>`
            select revision from bot_drafts where bot_id = ${botId}::uuid for update`
        if (held?.revision !== change.draftRevision) return BOT_FAILURE.DraftStale
      }
      // The bot's row is held while the version is read and written (record 0002, rules 2 and 4): a save over a version that another save has passed
      // is refused, one over a version that only the service's own versions have passed (the sources that its runs found) is not (I-202)
      const bot = await holdBot(transaction, botId)
      if (bot === null || bot.userId !== userId || bot.deleted) return BOT_FAILURE.NotFound
      if (
        change.version > bot.version ||
        !(await settingsUnchangedSince(transaction, botId, change.version, bot.version))
      ) {
        return BOT_FAILURE.StaleVersion
      }
      const newest = await transaction.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId, version: bot.version } }
      })
      const before = await readSettings(this.readings, botId, newest.configuration)
      // The change of the bot's uses that goes with the settings (a private feed) is written before the version, which then holds both (I-207)
      if (change.uses !== undefined) await applyUses(transaction, botId, change.uses, change.at)
      // What a save of the same settings under the same name changes is nothing: it makes no version
      await appendVersion(transaction, botId, bot, {
        author: change.author ?? VERSION_AUTHOR.User,
        authorUserId: change.authorUserId,
        at: change.at,
        configuration: change.configuration,
        settingsChanged: !isDeepStrictEqual(plain(before), plain(change.configuration)),
        ...(change.name !== undefined && { name: change.name })
      })
      await transaction.bot.update({
        where: { id: botId },
        data: { tagKeys: tagKeysOf(change.configuration), language: change.configuration.language }
      })
      // A draft that is published is gone with the save
      if (change.draftRevision !== undefined) await transaction.botDraft.deleteMany({ where: { botId } })
      // The token of a destination the new version no longer has goes with it
      const kept = change.configuration.destinations.map((destination) => destination.id)
      await transaction.botSecret.deleteMany({ where: { botId, destinationId: { notIn: kept } } })
      const row = await transaction.bot.findUniqueOrThrow({
        where: { id: botId },
        include: { secrets: { select: TOKEN_STATUS, orderBy: { destinationId: 'asc' } } }
      })
      return storedBotOf(row, change.configuration, row.secrets)
    })
  }

  async rename(
    userId: string,
    botId: string,
    name: string,
    at: Date,
    authorUserId: string = userId
  ): Promise<StoredBot | null> {
    const renamed = await this.database.$transaction(async (transaction) => {
      const bot = await holdBot(transaction, botId)
      if (bot === null || bot.userId !== userId || bot.deleted) return false
      // The name is the bot's own, whatever its version; a new name is a version of its own (I-202)
      await appendVersion(transaction, botId, bot, { author: VERSION_AUTHOR.User, authorUserId, at, name })
      return true
    })
    return renamed ? this.find(userId, botId) : null
  }

  async delete(userId: string, botId: string, at: Date): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      const { count } = await transaction.bot.updateMany({
        where: { id: botId, userId, deletedAt: null },
        data: { deletedAt: at, updatedAt: at }
      })
      // A deleted bot never runs again: its own keys are erased with it, and the user's stay (I-188)
      if (count === 1) await transaction.botApiKey.deleteMany({ where: { botId } })
      return count === 1
    })
  }

  async setState(
    userId: string | null,
    botId: string,
    change: { readonly state: BotState; readonly pauseReason: PauseReason | null; readonly at: Date }
  ): Promise<StoredBot | null> {
    const { count } = await this.database.bot.updateMany({
      where: {
        id: botId,
        ...(userId !== null && { userId }),
        deletedAt: null,
        // A pause by the service for its own reason does not take the place of the plan's, which the plan's choice gives back (task 17.9)
        ...(userId === null &&
          change.state === BOT_STATE.Paused && {
            OR: [{ pauseReason: null }, { pauseReason: { not: PAUSE_REASON.Plan } }]
          })
      },
      data: { state: change.state, pauseReason: change.pauseReason, updatedAt: change.at }
    })
    if (count === 0) return null
    const { userId: owner } = await this.database.bot.findUniqueOrThrow({
      where: { id: botId },
      select: { userId: true }
    })
    return this.find(owner, botId)
  }

  async setRunnerGroup(
    botId: string,
    group: string,
    at: Date
  ): Promise<{ readonly bot: StoredBot; readonly before: string } | null> {
    const current = await this.database.bot.findFirst({
      where: { id: botId, deletedAt: null },
      select: { userId: true, runnerGroup: true }
    })
    if (current === null) return null
    const { count } = await this.database.bot.updateMany({
      where: { id: botId, deletedAt: null },
      data: { runnerGroup: group, updatedAt: at }
    })
    const bot = count === 0 ? null : await this.find(current.userId, botId)
    return bot && { bot, before: current.runnerGroup }
  }

  async keptBots(): Promise<KeptBot[]> {
    const bots = await this.database.bot.findMany({ select: { id: true, userId: true, version: true } })
    const owners = new Map(bots.map(({ id, userId }) => [id, userId]))
    const versions = await this.database.botVersion.findMany({
      where: { OR: bots.map(({ id, version }) => ({ botId: id, version })) },
      select: { botId: true, configuration: true }
    })
    const kept: KeptBot[] = []
    for (const { botId, configuration } of versions) {
      // A bot that cannot be read keeps its posts: the retention deletes nothing for it (I-179)
      const read = await readSettingsOrSkip(this.readings, botId, configuration)
      const userId = owners.get(botId)
      if (read?.retention.enabled === true && userId !== undefined) {
        kept.push({ botId, userId, days: read.retention.days })
      }
    }
    return kept
  }

  async activeSchedules(): Promise<ScheduledBot[]> {
    const bots = await this.database.bot.findMany({
      where: { state: BOT_STATE.Active, deletedAt: null },
      select: { id: true, version: true, runnerGroup: true }
    })
    const groups = new Map(bots.map(({ id, runnerGroup }) => [id, runnerGroup]))
    const versions = await this.database.botVersion.findMany({
      where: { OR: bots.map(({ id, version }) => ({ botId: id, version })) },
      select: { botId: true, configuration: true }
    })
    const scheduled: ScheduledBot[] = []
    for (const { botId, configuration } of versions) {
      const read = await readSettingsOrSkip(this.readings, botId, configuration)
      if (read === null) continue
      scheduled.push({
        id: botId,
        runnerGroup: groups.get(botId) ?? DEFAULT_RUNNER_GROUP,
        times: read.schedule.times,
        timeZone: read.timeZone
      })
    }
    return scheduled
  }

  recordSources(
    botId: string,
    change: {
      readonly author: VersionAuthor
      readonly authorUserId?: string | undefined
      readonly at: Date
      readonly into?: 'first' | 'newest'
    }
  ): Promise<boolean> {
    return this.database.$transaction(
      async (transaction) => (await reconcileSources(transaction, botId, change)) !== null
    )
  }

  async changeSources(
    botId: string,
    change: {
      readonly author: VersionAuthor
      readonly authorUserId?: string | undefined
      readonly at: Date
      readonly uses: UsesChange
    }
  ): Promise<boolean> {
    return (await changeSources(this.database, botId, change)) !== null
  }

  async automaticVersions(botId: string, limit: number): Promise<AutomaticVersion[]> {
    const rows = await this.database.botVersion.findMany({
      where: { botId, author: VERSION_AUTHOR.Service },
      orderBy: { version: 'desc' },
      take: limit,
      select: { version: true, createdAt: true, sourcesChange: true }
    })
    const changes = rows.flatMap(({ version, createdAt, sourcesChange }) => {
      const read = sourcesChangeSchema.safeParse(sourcesChange)
      return read.success ? [{ version, at: createdAt, change: read.data }] : []
    })
    // A run that was erased since is not named: there is nothing to open
    const named = [
      ...new Set(changes.flatMap(({ change }) => change.added.flatMap(({ runId }) => (runId === null ? [] : [runId]))))
    ]
    const existing = new Set(
      (await this.database.run.findMany({ where: { id: { in: named }, botId }, select: { id: true } })).map(
        ({ id }) => id
      )
    )
    return changes.map(({ version, at, change }) => ({
      version,
      at,
      change: {
        ...change,
        added: change.added.map((source) => ({
          ...source,
          runId: source.runId !== null && existing.has(source.runId) ? source.runId : null
        }))
      }
    }))
  }

  async settingsUnchangedSince(botId: string, version: number): Promise<boolean> {
    const bot = await this.database.bot.findUnique({ where: { id: botId }, select: { version: true } })
    return bot !== null && settingsUnchangedSince(this.database, botId, version, bot.version)
  }

  async onlyAutomaticSince(botId: string, version: number): Promise<boolean> {
    const bot = await this.database.bot.findUnique({ where: { id: botId }, select: { version: true } })
    return bot !== null && onlyAutomaticSince(this.database, botId, version, bot.version)
  }

  async configurationOf(botId: string, version: number): Promise<BotConfiguration | null> {
    const row = await this.database.botVersion.findUnique({ where: { botId_version: { botId, version } } })
    return row && readSettings(this.readings, botId, row.configuration)
  }

  async restsOf(botId: string, at: Date): Promise<PlanRests> {
    const rows = await this.database.planRest.findMany({
      where: { botId, since: { lte: at } },
      select: { kind: true, ref: true }
    })
    return {
      topics: rows.filter(({ kind }) => kind === 'topic').map(({ ref }) => ref),
      items: rows.filter(({ kind }) => kind === 'fixed_item').map(({ ref }) => ref)
    }
  }
}
