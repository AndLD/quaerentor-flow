import {
  LEGAL_DOCUMENTS,
  LEGAL_VERSION_STATUS,
  type LegalAdmin,
  type LegalDocument,
  type LegalPublished,
  type LegalSummary,
  type LegalTexts,
  type LegalVersion,
  isAcceptedLegalDocument
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import {
  isInForce,
  type LegalCancelResult,
  type LegalVersionBook,
  type LegalVersionEntry
} from '../../accounts/index.js'

/** The token of `LegalAdminPages` among the providers. */
export const LEGAL_ADMIN = Symbol('LegalAdminPages')

/** What the admin area counts of the acceptances. */
export interface LegalAdminStore {
  /** How many users accepted each version of the terms and the privacy policy, by `acceptanceKey`. */
  acceptedCounts(): Promise<ReadonlyMap<string, number>>
  /** The accounts that are asked to accept: the active ones. */
  activeUsers(): Promise<number>
}

export const acceptanceKey = (document: string, version: string): string => `${document}\u0000${version}`

/**
 * The legal pages in the admin area (task 14.11): every version of each page with its status and how many users accepted it, a new version
 * published, and one that has not taken effect cancelled. A version in force or replaced is kept for good.
 */
export class LegalAdminPages {
  constructor(
    private readonly book: LegalVersionBook,
    private readonly store: LegalAdminStore,
    private readonly clock: Clock
  ) {}

  async read(): Promise<LegalAdmin> {
    const now = this.clock.now()
    const [histories, counts, activeUsers] = await Promise.all([
      this.book.histories(),
      this.store.acceptedCounts(),
      this.store.activeUsers()
    ])
    return {
      activeUsers,
      documents: LEGAL_DOCUMENTS.map((document) => {
        const history = histories.get(document)
        return {
          document,
          accepted: isAcceptedLegalDocument(document),
          versions: (history ?? [])
            .map((entry): LegalVersion =>
              versionOf(entry, status(history, entry, now), counts.get(acceptanceKey(document, entry.version)) ?? 0)
            )
            .reverse()
        }
      })
    }
  }

  publish(
    document: LegalDocument,
    admin: string,
    texts: LegalTexts,
    summary: LegalSummary,
    effectiveAt: string | undefined
  ): Promise<LegalPublished> {
    return this.book.publish(
      document,
      admin,
      texts,
      summary,
      effectiveAt === undefined ? undefined : new Date(effectiveAt)
    )
  }

  cancel(document: LegalDocument, version: string): Promise<LegalCancelResult> {
    return this.book.cancel(document, version)
  }
}

function status(
  history: Parameters<typeof isInForce>[0] | undefined,
  entry: LegalVersionEntry,
  now: Date
): LegalVersion['status'] {
  if (history !== undefined && isInForce(history, entry.version, now)) return LEGAL_VERSION_STATUS.InForce
  return entry.effectiveAt > now ? LEGAL_VERSION_STATUS.Scheduled : LEGAL_VERSION_STATUS.Replaced
}

function versionOf(entry: LegalVersionEntry, state: LegalVersion['status'], acceptedBy: number): LegalVersion {
  return {
    version: entry.version,
    effectiveAt: entry.effectiveAt.toISOString(),
    publishedAt: entry.publishedAt === null ? null : entry.publishedAt.toISOString(),
    summary: entry.summary,
    status: state,
    acceptedBy
  }
}
