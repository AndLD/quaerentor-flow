import { BOT_STATE, PAUSE_REASON, type BotState, type PauseReason } from '@quaerentor/contracts'
import { z } from 'zod'
import type { Database } from '../../database/index.js'
import type { AdminBotRecord, BotAdminStore, BotPosition } from '../application/bot-admin-store.js'

const FIELDS = {
  id: true,
  name: true,
  state: true,
  pauseReason: true,
  version: true,
  runnerGroup: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { email: true } }
} as const

interface Row {
  readonly id: string
  readonly name: string
  readonly state: string
  readonly pauseReason: string | null
  readonly version: number
  readonly runnerGroup: string
  readonly userId: string
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly user: { readonly email: string | null }
}

const stateOf = (state: string): BotState => (state === BOT_STATE.Paused ? BOT_STATE.Paused : BOT_STATE.Active)
const reasonOf = (reason: string | null): PauseReason | undefined =>
  Object.values(PAUSE_REASON).find((known) => known === reason)

const botOf = (row: Row): AdminBotRecord => {
  const reason = reasonOf(row.pauseReason)
  return {
    id: row.id,
    name: row.name,
    state: stateOf(row.state),
    ...(reason && { pauseReason: reason }),
    version: row.version,
    runnerGroup: row.runnerGroup,
    ownerId: row.userId,
    ownerEmail: row.user.email,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

const uuid = z.uuid()

/** A search as the text to find in a column: Prisma passes `contains` to LIKE as it is, so a `%` or a `_` is a character of the text. */
const literal = (search: string): string => search.replace(/[\\%_]/g, (character) => `\\${character}`)

/** The bots of every user, read from the store for the admin area. */
export class PrismaBotAdminStore implements BotAdminStore {
  constructor(private readonly database: Database) {}

  async page(search: string, after: BotPosition | null, size: number): Promise<readonly AdminBotRecord[]> {
    const text = literal(search)
    const rows = await this.database.bot.findMany({
      where: {
        deletedAt: null,
        AND: [
          search === ''
            ? {}
            : {
                OR: [
                  { name: { contains: text, mode: 'insensitive' } },
                  { user: { email: { contains: text, mode: 'insensitive' } } },
                  ...(uuid.safeParse(search).success ? [{ id: search }, { userId: search }] : [])
                ]
              },
          after === null
            ? {}
            : { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] }
        ]
      },
      select: FIELDS,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: size
    })
    return rows.map(botOf)
  }

  async find(botId: string): Promise<AdminBotRecord | null> {
    const row = await this.database.bot.findFirst({ where: { id: botId, deletedAt: null }, select: FIELDS })
    return row === null ? null : botOf(row)
  }
}
