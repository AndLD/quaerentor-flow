import {
  LEGAL_DOCUMENTS,
  legalSummarySchema,
  legalTextsSchema,
  OPTIONAL_SITE_LANGUAGES,
  type LegalDocument,
  type LegalSummary,
  type LegalTexts
} from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import type { LegalVersionStore, NewLegalVersion, StoredLegalVersion } from '../application/legal-versions.js'

/** The legal versions an admin published, in the table `legal_versions`. */
export class PrismaLegalVersionStore implements LegalVersionStore {
  constructor(private readonly database: Pick<Database, 'legalVersion'>) {}

  async list(): Promise<readonly StoredLegalVersion[]> {
    const rows = await this.database.legalVersion.findMany({
      select: {
        document: true,
        version: true,
        effectiveAt: true,
        publishedAt: true,
        summaryUk: true,
        summaryEn: true,
        summaryOthers: true
      }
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
              summary: summaryOf(row.summaryUk, row.summaryEn, row.summaryOthers)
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
        summaryOthers: othersOf(row.summary),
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

/**
 * What a version changed, in each language: the two columns and the others that an admin wrote. A language whose value is no usable text is
 * left out alone, so that a summary is never lost for its neighbours.
 */
function summaryOf(uk: string, en: string, others: unknown): LegalSummary {
  const stored = typeof others === 'object' && others !== null && !Array.isArray(others) ? others : {}
  const kept = OPTIONAL_SITE_LANGUAGES.flatMap((language) => {
    const found = legalSummarySchema.shape[language].safeParse((stored as Record<string, unknown>)[language])
    return found.success && found.data !== undefined ? [[language, found.data] as const] : []
  })
  return { uk, en, ...Object.fromEntries(kept) }
}

/** The summaries of the languages other than Ukrainian and English, or none when an admin wrote no other. */
function othersOf(summary: LegalSummary): Record<string, string> | typeof Prisma.DbNull {
  const written = OPTIONAL_SITE_LANGUAGES.flatMap((language) => {
    const text = summary[language]
    return text === undefined ? [] : [[language, text] as const]
  })
  return written.length === 0 ? Prisma.DbNull : Object.fromEntries(written)
}
