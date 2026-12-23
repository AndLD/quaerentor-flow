import { DELIVERY_STATE } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import type { AdminPostRecord, AdminPostStore, PostPosition } from '../application/admin-post-store.js'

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

/** The posts of every bot in the store (task 13.5); a post is what a run sent, one delivery a destination. */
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

  async ownerOf(botId: string): Promise<string | null> {
    const bot = await this.database.bot.findFirst({ where: { id: botId, deletedAt: null }, select: { userId: true } })
    return bot?.userId ?? null
  }
}
