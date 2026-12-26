import type { Database } from '../../database/index.js'
import type { BotHistoryStore, VersionRow } from '../application/bot-history.js'

const SELECT = {
  version: true,
  createdAt: true,
  author: true,
  changes: true,
  configuration: true,
  sources: true,
  sourcesChange: true
} as const

/** Reads the versions of a bot for its history: the numbers above 0 only, since a version below 0 is the draft that a test run took. */
export class PrismaBotHistoryStore implements BotHistoryStore {
  constructor(private readonly database: Database) {}

  async hasBot(userId: string | null, botId: string): Promise<boolean> {
    const bot = await this.database.bot.findFirst({
      where: { id: botId, deletedAt: null, ...(userId !== null && { userId }) },
      select: { id: true }
    })
    return bot !== null
  }

  versionsBelow(botId: string, below: number | undefined, count: number): Promise<VersionRow[]> {
    return this.database.botVersion.findMany({
      where: { botId, version: { gt: 0, ...(below !== undefined && { lt: below }) } },
      orderBy: { version: 'desc' },
      take: count,
      select: SELECT
    })
  }

  findVersion(botId: string, version: number): Promise<VersionRow | null> {
    return version < 1
      ? Promise.resolve(null)
      : this.database.botVersion.findUnique({ where: { botId_version: { botId, version } }, select: SELECT })
  }

  async versionSourcesWithPrivate(botId: string): Promise<unknown[]> {
    const rows = await this.database.botVersion.findMany({
      where: { botId, version: { gt: 0 }, sources: { array_contains: [{ private: true }] } },
      select: { sources: true }
    })
    return rows.map(({ sources }) => sources)
  }

  async runsThere(botId: string, runIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (runIds.length === 0) return new Set()
    const rows = await this.database.run.findMany({ where: { botId, id: { in: [...runIds] } }, select: { id: true } })
    return new Set(rows.map(({ id }) => id))
  }
}
