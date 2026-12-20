import type { Database } from '../../database/index.js'
import type { DeletionRepository, StoredDeletion } from '../application/deletion-repository.js'

export class PrismaDeletionRepository implements DeletionRepository {
  constructor(private readonly database: Database) {}

  async request(deletion: StoredDeletion): Promise<{ readonly deletion: StoredDeletion; readonly made: boolean }> {
    // The row is the user's id, so two requests at once make one row and the second reads the first's
    const { count } = await this.database.accountDeletion.createMany({ data: deletion, skipDuplicates: true })
    return {
      deletion: await this.database.accountDeletion.findUniqueOrThrow({ where: { userId: deletion.userId } }),
      made: count > 0
    }
  }

  find(userId: string): Promise<StoredDeletion | null> {
    return this.database.accountDeletion.findUnique({ where: { userId } })
  }

  async cancel(userId: string, now: Date): Promise<StoredDeletion | null> {
    return this.database.$transaction(async (transaction) => {
      const found = await transaction.accountDeletion.findUnique({ where: { userId } })
      if (found === null) return null
      // An erasure holding the row finishes first: nothing is deleted here then, and the account is gone
      const { count } = await transaction.accountDeletion.deleteMany({ where: { userId, eraseAt: { gt: now } } })
      return count > 0 ? found : null
    })
  }

  async bringForward(userId: string, at: Date): Promise<void> {
    await this.database.accountDeletion.updateMany({ where: { userId, eraseAt: { gt: at } }, data: { eraseAt: at } })
  }

  async due(now: Date): Promise<string[]> {
    const rows = await this.database.accountDeletion.findMany({
      where: { eraseAt: { lte: now } },
      orderBy: { eraseAt: 'asc' },
      select: { userId: true }
    })
    return rows.map(({ userId }) => userId)
  }

  within(from: Date, to: Date): Promise<{ userId: string; eraseAt: Date }[]> {
    return this.database.accountDeletion.findMany({
      where: { eraseAt: { gt: from, lte: to } },
      orderBy: { eraseAt: 'asc' },
      select: { userId: true, eraseAt: true }
    })
  }
}
