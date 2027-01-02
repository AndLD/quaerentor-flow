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
import type { LegalChangeNotices, PublishedLegalVersion } from './legal-change-notices.js'

/** The token of `LegalAdminPages` among the providers. */
export const LEGAL_ADMIN = Symbol('LegalAdminPages')

/** What the admin area counts of the acceptances. */
export interface LegalAdminStore {
  /** How many users accepted each version of the terms and the privacy policy, by `acceptanceKey`. */
  acceptedCounts(): Promise<ReadonlyMap<string, number>>
  /** The accounts that are asked to accept: the active ones. */
  activeUsers(): Promise<number>
  /** Keeps the box "Also by email" of the form that published a version, for its cancellation (I-253). */
  rememberEmailChoice(document: string, version: string, choice: boolean): Promise<void>
  /** The box that the version was published with; none when the form had none, and for a version before I-253. */
  emailChoiceOf(document: string, version: string): Promise<boolean | null>
}

export const acceptanceKey = (document: string, version: string): string => `${document}\u0000${version}`

/**
 * The legal pages in the admin area (task 14.11): every version of each page with its status and how many users accepted it, a new version
 * published, and one that has not taken effect cancelled. A version in force or replaced is kept for good. The users are told of a new version
 * when it is published and of a cancellation of one they were told of (task I-154).
 */
export class LegalAdminPages {
  constructor(
    private readonly book: LegalVersionBook,
    private readonly store: LegalAdminStore,
    private readonly clock: Clock,
    private readonly changes: LegalChangeNotices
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

  async publish(
    document: LegalDocument,
    admin: string,
    texts: LegalTexts,
    summary: LegalSummary,
    effectiveAt: string | undefined,
    alsoByEmail?: boolean
  ): Promise<LegalPublished> {
    const published = await this.book.publish(
      document,
      admin,
      texts,
      summary,
      effectiveAt === undefined ? undefined : new Date(effectiveAt)
    )
    const entry = await this.entryOf(document, published.version)
    if (alsoByEmail !== undefined) await this.store.rememberEmailChoice(document, published.version, alsoByEmail)
    if (entry !== undefined) await this.changes.published(document, entry, alsoByEmail)
    return published
  }

  async cancel(document: LegalDocument, version: string): Promise<LegalCancelResult> {
    const entry = await this.entryOf(document, version)
    const result = await this.book.cancel(document, version)
    if (result === 'cancelled' && entry !== undefined) {
      await this.changes.cancelled(document, entry, (await this.store.emailChoiceOf(document, version)) ?? undefined)
    }
    return result
  }

  /** The version as the users are told of it; none for one that is not there, and for the first version of a page, which is told to nobody. */
  private async entryOf(document: LegalDocument, version: string): Promise<PublishedLegalVersion | undefined> {
    const entry = (await this.book.history(document)).find((candidate) => candidate.version === version)
    return entry?.publishedAt == null || entry.summary === null
      ? undefined
      : { version, effectiveAt: entry.effectiveAt, publishedAt: entry.publishedAt, summary: entry.summary }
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
