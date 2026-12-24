import { LEGAL_DOCUMENTS, legalTextsSchema, type LegalDocument, type LegalTexts } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { LegalVersionStore, NewLegalVersion, StoredLegalVersion } from '../application/legal-versions.js'

/** The legal versions an admin published, in the table `legal_versions`. */
export class PrismaLegalVersionStore implements LegalVersionStore {
  constructor(private readonly database: Pick<Database, 'legalVersion'>) {}

  async list(): Promise<readonly StoredLegalVersion[]> {
    const rows = await this.database.legalVersion.findMany({
      select: { document: true, version: true, effectiveAt: true, publishedAt: true, summaryUk: true, summaryEn: true }
    })
    return rows.flatMap((row) => {
      const document = documentOf(row.document)
      return document === null
        ? []
        : [
            {
              document,
              version: row.version,
              effectiveAt: row.effectiveAt,
              publishedAt: row.publishedAt,
              summary: { uk: row.summaryUk, en: row.summaryEn }
            }
          ]
    })
  }

  async textsOf(document: LegalDocument, version: string): Promise<LegalTexts | null> {
    const row = await this.database.legalVersion.findUnique({
      where: { document_version: { document, version } },
      select: { texts: true }
    })
    const parsed = legalTextsSchema.safeParse(row?.texts)
    return parsed.success ? parsed.data : null
  }

  async add(row: NewLegalVersion): Promise<void> {
    await this.database.legalVersion.create({
      data: {
        id: row.id,
        document: row.document,
        version: row.version,
        texts: row.texts,
        summaryUk: row.summary.uk,
        summaryEn: row.summary.en,
        effectiveAt: row.effectiveAt,
        publishedAt: row.publishedAt,
        publishedBy: row.publishedBy
      }
    })
  }

  async removeScheduled(document: LegalDocument, version: string, now: Date): Promise<boolean> {
    const { count } = await this.database.legalVersion.deleteMany({
      where: { document, version, effectiveAt: { gt: now } }
    })
    return count > 0
  }
}

const documentOf = (value: string): LegalDocument | null =>
  LEGAL_DOCUMENTS.find((document) => document === value) ?? null
