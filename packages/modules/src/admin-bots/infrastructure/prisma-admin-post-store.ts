import type { PeriodCounts } from '@quaerentor/contracts'
import { DELIVERY_STATE, RUN_STATE, UNPUBLISHED_TRIGGERS } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import type { AdminPostRecord, AdminPostStore, ChannelCounts, PostPosition } from '../application/admin-post-store.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface Listed {
  readonly run_id: string
  readonly bot_id: string
  readonly bot_name: string
  readonly owner_email: string | null
  readonly at: Date
}

/** The condition of a search: part of the bot's name or the owner's email, or a whole id of the bot or the run. */
function matching(search: string): Prisma.Sql {
  if (search === '') return Prisma.empty
  const like = `%${search.replaceAll(/[\\%_]/g, '\\$&')}%`
  const byId = UUID.test(search) ? Prisma.sql`OR b.id = ${search}::uuid OR d.run_id = ${search}::uuid` : Prisma.empty
  return Prisma.sql`AND (b.name ILIKE ${like} OR u.email ILIKE ${like} ${byId})`
}

/** The posts of every bot and their counts in the store (task 13.5); a post is what a run sent, one delivery a destination. */
export class PrismaAdminPostStore implements AdminPostStore {
  constructor(private readonly database: Database) {}

  async page(search: string, after: PostPosition | null, size: number): Promise<readonly AdminPostRecord[]> {
    const cursor =
      after === null
        ? Prisma.empty
        : Prisma.sql`HAVING (min(d.created_at), d.run_id) < (${after.at}, ${after.runId}::uuid)`
    const rows = await this.database.$queryRaw<Listed[]>`
      SELECT d.run_id, d.bot_id, b.name AS bot_name, u.email AS owner_email, min(d.created_at) AS at
      FROM deliveries d
      JOIN bots b ON b.id = d.bot_id
      JOIN users u ON u.id = b.user_id
      WHERE b.deleted_at IS NULL ${matching(search)}
      GROUP BY d.run_id, d.bot_id, b.name, u.email
      ${cursor}
      ORDER BY at DESC, d.run_id DESC
      LIMIT ${size}`
    const deliveries = await this.database.delivery.findMany({
      where: { runId: { in: rows.map((row) => row.run_id) } },
      orderBy: { destinationId: 'asc' }
    })
    return rows.map((row) => ({
      runId: row.run_id,
      botId: row.bot_id,
      botName: row.bot_name,
      ownerEmail: row.owner_email,
      at: row.at,
      destinations: deliveries
        .filter((delivery) => delivery.runId === row.run_id)
        .map(({ destinationId, chat, state, error }) => ({
          destinationId,
          chat,
          state: Object.values(DELIVERY_STATE).find((known) => known === state) ?? DELIVERY_STATE.Pending,
          error
        }))
    }))
  }

  async countsSince(since: Date): Promise<PeriodCounts> {
    const [found, taken, rejected, published, deleted] = await Promise.all([
      this.database.runCandidate.count({
        where: { run: { createdAt: { gte: since }, trigger: { notIn: [...UNPUBLISHED_TRIGGERS] } } }
      }),
      this.database.item.count({ where: { createdAt: { gte: since } } }),
      this.database.run.count({ where: { createdAt: { gte: since }, state: RUN_STATE.Rejected } }),
      this.runsOfDeliveries({ deliveredAt: { gte: since } }),
      this.runsOfDeliveries({ deletedAt: { gte: since } })
    ])
    return { found, taken, published, rejected, deleted }
  }

  async channelsSince(since: Date): Promise<readonly ChannelCounts[]> {
    const count = (where: Prisma.DeliveryWhereInput): Promise<{ chat: string; _count: { _all: number } }[]> =>
      this.database.delivery
        .groupBy({ by: ['chat'], where, _count: { _all: true } })
        .then((rows) => rows.map(({ chat, _count }) => ({ chat, _count })))
    const [published, deleted] = await Promise.all([
      count({ deliveredAt: { gte: since } }),
      count({ deletedAt: { gte: since } })
    ])
    const of = (rows: typeof published, chat: string): number => rows.find((row) => row.chat === chat)?._count._all ?? 0
    return [...new Set([...published, ...deleted].map((row) => row.chat))]
      .sort((first, second) => first.localeCompare(second))
      .map((chat) => ({ chat, published: of(published, chat), deleted: of(deleted, chat) }))
  }

  async ownerOf(botId: string): Promise<string | null> {
    const bot = await this.database.bot.findFirst({ where: { id: botId, deletedAt: null }, select: { userId: true } })
    return bot?.userId ?? null
  }

  /** How many posts the deliveries that match belong to: one a run, however many destinations. */
  private async runsOfDeliveries(where: Prisma.DeliveryWhereInput): Promise<number> {
    return (await this.database.delivery.findMany({ where, distinct: ['runId'], select: { runId: true } })).length
  }
}
