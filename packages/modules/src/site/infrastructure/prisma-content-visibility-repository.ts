import { contentKeySchema } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { ContentVisibilityRepository } from '../application/content-visibility-repository.js'
import type { ContentVisibilityRecord } from '../application/content-access.js'

export class PrismaContentVisibilityRepository implements ContentVisibilityRepository {
  constructor(private readonly database: Database) {}

  async all(): Promise<ContentVisibilityRecord[]> {
    const rows = await this.database.contentVisibility.findMany()
    // A row whose key left the catalog names nothing of the website: it is not an entry
    return rows.flatMap(({ key, visible, updatedAt, updatedBy }) => {
      const known = contentKeySchema.safeParse(key)
      return known.success ? [{ key: known.data, visible, changedAt: updatedAt, changedBy: updatedBy }] : []
    })
  }

  async save({ key, visible, changedAt, changedBy }: ContentVisibilityRecord): Promise<void> {
    await this.database.contentVisibility.upsert({
      where: { key },
      create: { key, visible, updatedAt: changedAt, updatedBy: changedBy },
      update: { visible, updatedAt: changedAt, updatedBy: changedBy }
    })
  }

  async emailsOf(ids: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    if (ids.length === 0) return new Map()
    const users = await this.database.user.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, email: true }
    })
    return new Map(users.map(({ id, email }) => [id, email]))
  }
}
