import type { BotConfiguration } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { BotDraftRepository } from '../application/bot-draft-repository.js'
import { readSettings, type SettingsReadings, UNWATCHED_SETTINGS } from '../application/settings-readings.js'
import { settingsUnchangedSince } from '../../bot-versions/index.js'
import { BOT_FAILURE, type BotFailure, type StoredDraft } from '../application/stored-bot.js'

interface DraftRow {
  readonly botId: string
  readonly baseVersion: number
  readonly revision: number
  readonly configuration: unknown
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** A stored draft is read through the schema (I-179), so that a run never takes a shape the API would refuse. */
const draftOf = (row: DraftRow, configuration: BotConfiguration): StoredDraft => ({
  botId: row.botId,
  baseVersion: row.baseVersion,
  revision: row.revision,
  configuration,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt
})

export class PrismaBotDraftRepository implements BotDraftRepository {
  constructor(
    private readonly database: Database,
    private readonly readings: SettingsReadings = UNWATCHED_SETTINGS
  ) {}

  private async read(row: DraftRow): Promise<StoredDraft> {
    return draftOf(row, await readSettings(this.readings, row.botId, row.configuration))
  }

  async find(userId: string, botId: string): Promise<StoredDraft | null> {
    const row = await this.database.botDraft.findFirst({ where: { botId, bot: { userId, deletedAt: null } } })
    return row && this.read(row)
  }

  create(
    userId: string,
    botId: string,
    change: { readonly version: number; readonly configuration: BotConfiguration; readonly at: Date }
  ): Promise<StoredDraft | BotFailure> {
    return this.database.$transaction(async (transaction) => {
      const bot = await transaction.bot.findFirst({ where: { id: botId, userId, deletedAt: null } })
      if (bot === null) return BOT_FAILURE.NotFound
      // A bot that only the service's own versions have passed is the one the page read (I-202)
      if (!(await settingsUnchangedSince(transaction, botId, change.version, bot.version)))
        return BOT_FAILURE.StaleVersion
      const { count } = await transaction.botDraft.createMany({
        data: {
          botId,
          baseVersion: bot.version,
          revision: 1,
          configuration: change.configuration,
          createdAt: change.at,
          updatedAt: change.at
        },
        skipDuplicates: true
      })
      if (count === 0) return BOT_FAILURE.DraftStale
      return this.read(await transaction.botDraft.findUniqueOrThrow({ where: { botId } }))
    })
  }

  replace(
    userId: string,
    botId: string,
    change: { readonly revision: number; readonly configuration: BotConfiguration; readonly at: Date }
  ): Promise<StoredDraft | BotFailure> {
    return this.database.$transaction(async (transaction) => {
      const bot = await transaction.bot.findFirst({
        where: { id: botId, userId, deletedAt: null },
        select: { id: true }
      })
      if (bot === null) return BOT_FAILURE.NotFound
      // A conditional update: a save over a revision that another save has passed changes no row
      const { count } = await transaction.botDraft.updateMany({
        where: { botId, revision: change.revision },
        data: { revision: change.revision + 1, configuration: change.configuration, updatedAt: change.at }
      })
      // Moved on, or published or discarded in another window: the page's copy is not the draft's now
      if (count === 0) return BOT_FAILURE.DraftStale
      return this.read(await transaction.botDraft.findUniqueOrThrow({ where: { botId } }))
    })
  }

  async discard(userId: string, botId: string): Promise<boolean> {
    const { count } = await this.database.botDraft.deleteMany({ where: { botId, bot: { userId, deletedAt: null } } })
    return count > 0
  }
}
