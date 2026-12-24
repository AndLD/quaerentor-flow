import {
  type Limit,
  BOT_STATE,
  botConfigurationSchema,
  noneLive,
  PAUSE_REASON,
  type BotConfiguration,
  type BotState,
  type PauseReason
} from '@quaerentor/contracts'
import { DEFAULT_RUNNER_GROUP } from '@quaerentor/kernel'
import { reached } from '../../plans/index.js'
import type { Database } from '../../database/index.js'
import type { BotRepository } from '../application/bot-repository.js'
import type { KeptBot } from '../application/bot-retention.js'
import type { ScheduledBot } from '../application/bot-schedules.js'
import {
  BOT_FAILURE,
  type BotFailure,
  type BotSummary,
  type ListedBot,
  type StoredBot
} from '../application/stored-bot.js'
import { nextVersion } from '../domain/bot-version.js'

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

/** A stored configuration is read through its schema, so that a run never takes a shape the API would refuse. */
const storedBotOf = (row: BotRow, configuration: unknown, secrets: readonly SecretRow[]): StoredBot => ({
  ...summaryOf(row),
  userId: row.userId,
  runnerGroup: row.runnerGroup,
  createdAt: row.createdAt,
  configuration: botConfigurationSchema.parse(configuration),
  tokens: secrets.map(({ destinationId, hint, updatedAt }) => ({ destinationId, hint, updatedAt }))
})

export class PrismaBotRepository implements BotRepository {
  constructor(private readonly database: Database) {}

  async create(bot: StoredBot, allowed: Limit): Promise<boolean> {
    // A new bot is active: a pause comes later, by `setState`
    const { id, userId, name, state, runnerGroup, version, configuration, createdAt, updatedAt } = bot
    return this.database.$transaction(async (transaction) => {
      // Record 0002, rule 1: the user's row first; it is held for the count and the save
      await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
      if (reached(await transaction.bot.count({ where: { userId, deletedAt: null } }), allowed)) return false
      await transaction.bot.create({ data: { id, userId, name, state, runnerGroup, version, createdAt, updatedAt } })
      await transaction.botVersion.create({ data: { botId: id, version, configuration, createdAt } })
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
    return rows.flatMap((row) =>
      row.versions.map(({ configuration }) => {
        const { schedule, timeZone, destinations } = botConfigurationSchema.parse(configuration)
        return {
          ...summaryOf(row),
          times: schedule.times,
          timeZone,
          live: !noneLive(destinations)
        }
      })
    )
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
    return storedBotOf(row, version.configuration, row.secrets)
  }

  async saveVersion(
    userId: string,
    botId: string,
    change: {
      readonly version: number
      readonly name?: string | undefined
      readonly configuration: BotConfiguration
      readonly at: Date
      readonly draftRevision?: number | undefined
    }
  ): Promise<StoredBot | BotFailure> {
    const version = nextVersion(change.version)
    return this.database.$transaction(async (transaction) => {
      if (change.draftRevision !== undefined) {
        // Publishing a draft: its row is held first, so that a draft saved or discarded meanwhile refuses the save before anything is written
        const [held] = await transaction.$queryRaw<{ revision: number }[]>`
            select revision from bot_drafts where bot_id = ${botId}::uuid for update`
        if (held?.revision !== change.draftRevision) return BOT_FAILURE.DraftStale
      }
      // A conditional update: a save over a version that another save has passed changes no row (record 0002, rules 2 and 4)
      const { count } = await transaction.bot.updateMany({
        where: { id: botId, userId, deletedAt: null, version: change.version },
        data: { ...(change.name !== undefined && { name: change.name }), version, updatedAt: change.at }
      })
      if (count === 0) {
        const exists = await transaction.bot.count({ where: { id: botId, userId, deletedAt: null } })
        return exists === 0 ? BOT_FAILURE.NotFound : BOT_FAILURE.StaleVersion
      }
      await transaction.botVersion.create({
        data: { botId, version, configuration: change.configuration, createdAt: change.at }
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

  async rename(userId: string, botId: string, name: string, at: Date): Promise<StoredBot | null> {
    const { count } = await this.database.bot.updateMany({
      where: { id: botId, userId, deletedAt: null },
      data: { name, updatedAt: at }
    })
    return count === 0 ? null : this.find(userId, botId)
  }

  async delete(userId: string, botId: string, at: Date): Promise<boolean> {
    const { count } = await this.database.bot.updateMany({
      where: { id: botId, userId, deletedAt: null },
      data: { deletedAt: at, updatedAt: at }
    })
    return count === 1
  }

  async setState(
    userId: string | null,
    botId: string,
    change: { readonly state: BotState; readonly pauseReason: PauseReason | null; readonly at: Date }
  ): Promise<StoredBot | null> {
    const { count } = await this.database.bot.updateMany({
      where: { id: botId, ...(userId !== null && { userId }), deletedAt: null },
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
    return versions.flatMap(({ botId, configuration }) => {
      const { retention } = botConfigurationSchema.parse(configuration)
      const userId = owners.get(botId)
      return retention.enabled && userId !== undefined ? [{ botId, userId, days: retention.days }] : []
    })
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
    return versions.map(({ botId, configuration }) => {
      const { schedule, timeZone } = botConfigurationSchema.parse(configuration)
      return { id: botId, runnerGroup: groups.get(botId) ?? DEFAULT_RUNNER_GROUP, times: schedule.times, timeZone }
    })
  }

  async configurationOf(botId: string, version: number): Promise<BotConfiguration | null> {
    const row = await this.database.botVersion.findUnique({ where: { botId_version: { botId, version } } })
    return row && botConfigurationSchema.parse(row.configuration)
  }
}
