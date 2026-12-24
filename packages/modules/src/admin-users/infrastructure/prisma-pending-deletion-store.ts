import type { Database } from '../../database/index.js'
import type { PendingDeletionRecord, PendingDeletionStore } from '../application/pending-deletions.js'

const SELECT = {
  userId: true,
  requestedAt: true,
  eraseAt: true,
  user: { select: { email: true, name: true, _count: { select: { roles: true } } } }
} as const

interface Row {
  readonly userId: string
  readonly requestedAt: Date
  readonly eraseAt: Date
  readonly user: {
    readonly email: string | null
    readonly name: string | null
    readonly _count: { readonly roles: number }
  }
}

const recordOf = ({ userId, requestedAt, eraseAt, user }: Row): PendingDeletionRecord => ({
  userId,
  email: user.email,
  name: user.name,
  requestedAt,
  eraseAt,
  admin: user._count.roles > 0
})

/** The deletions that wait, with their users, in the store. */
export class PrismaPendingDeletionStore implements PendingDeletionStore {
  constructor(private readonly database: Database) {}

  async list(): Promise<readonly PendingDeletionRecord[]> {
    const rows = await this.database.accountDeletion.findMany({
      orderBy: [{ eraseAt: 'asc' }, { userId: 'asc' }],
      select: SELECT
    })
    return rows.map(recordOf)
  }

  async find(userId: string): Promise<PendingDeletionRecord | null> {
    const row = await this.database.accountDeletion.findUnique({ where: { userId }, select: SELECT })
    return row === null ? null : recordOf(row)
  }
}
