import type { Database } from '../../database/index.js'
import type { SiteDocumentRecord, SiteDocuments } from '../application/site-documents.js'

const UNIQUE_VIOLATION = 'P2002'

export class PrismaSiteDocuments implements SiteDocuments {
  constructor(private readonly database: Database) {}

  async all(): Promise<SiteDocumentRecord[]> {
    const rows = await this.database.siteDocument.findMany()
    return rows.map(({ key, document, updatedAt, updatedBy }) => ({
      key,
      document,
      changedAt: updatedAt,
      changedBy: updatedBy
    }))
  }

  async save({ key, document, changedAt, changedBy }: SiteDocumentRecord): Promise<void> {
    const json = document as object
    await this.database.siteDocument.upsert({
      where: { key },
      create: { key, document: json, updatedAt: changedAt, updatedBy: changedBy },
      update: { document: json, updatedAt: changedAt, updatedBy: changedBy }
    })
  }

  async saveIfRevision(
    { key, document, changedAt, changedBy }: SiteDocumentRecord,
    revision: number | null
  ): Promise<boolean> {
    const json = document as object
    if (revision === null) {
      try {
        await this.database.siteDocument.create({
          data: { key, document: json, updatedAt: changedAt, updatedBy: changedBy }
        })
        return true
      } catch (error) {
        if ((error as { code?: unknown }).code === UNIQUE_VIOLATION) return false
        throw error
      }
    }
    const { count } = await this.database.siteDocument.updateMany({
      where: { key, document: { path: ['revision'], equals: revision } },
      data: { document: json, updatedAt: changedAt, updatedBy: changedBy }
    })
    return count === 1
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
