import type { Database } from '../../database/index.js'
import type { SiteDocumentRecord, SiteDocuments } from '../application/site-documents.js'

const UNIQUE_VIOLATION = 'P2002'

/** What a write needs of the database or of a transaction on it. */
type Writer = Pick<Database, 'siteDocument'>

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

  async save(record: SiteDocumentRecord): Promise<void> {
    await this.keep(this.database, record)
  }

  private async keep(database: Writer, { key, document, changedAt, changedBy }: SiteDocumentRecord): Promise<void> {
    const json = document as object
    await database.siteDocument.upsert({
      where: { key },
      create: { key, document: json, updatedAt: changedAt, updatedBy: changedBy },
      update: { document: json, updatedAt: changedAt, updatedBy: changedBy }
    })
  }

  /** Keeps a document over the one that holds `revision`, or as the first when it is none; false when another save came first. */
  private async keepIfRevision(
    database: Writer,
    { key, document, changedAt, changedBy }: SiteDocumentRecord,
    revision: number | null
  ): Promise<boolean> {
    const json = document as object
    if (revision === null) {
      await database.siteDocument.create({ data: { key, document: json, updatedAt: changedAt, updatedBy: changedBy } })
      return true
    }
    const { count } = await database.siteDocument.updateMany({
      where: { key, document: { path: ['revision'], equals: revision } },
      data: { document: json, updatedAt: changedAt, updatedBy: changedBy }
    })
    return count === 1
  }

  async saveIfRevision(
    record: SiteDocumentRecord,
    revision: number | null,
    alongside?: SiteDocumentRecord
  ): Promise<boolean> {
    try {
      return await this.database.$transaction(async (transaction) => {
        if (!(await this.keepIfRevision(transaction, record, revision))) return false
        if (alongside !== undefined) await this.keep(transaction, alongside)
        return true
      })
    } catch (error) {
      if ((error as { code?: unknown }).code === UNIQUE_VIOLATION) return false
      throw error
    }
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
