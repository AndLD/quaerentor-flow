import type { LegalDocument, LegalSummary } from '@quaerentor/contracts'
import { writtenIn } from '../../notifications/index.js'
import { type Logger, NOTIFICATION_KIND, type NoticeParams, type NotificationKind } from '@quaerentor/kernel'
import type { Notices } from '../../notifications/index.js'

/** A version an admin published: the first version of a page, a content file, has no time of publication and no summary, and is told to nobody. */
export interface PublishedLegalVersion {
  readonly version: string
  readonly effectiveAt: Date
  readonly publishedAt: Date
  readonly summary: LegalSummary
}

/** What the users are told of a version: the page, the version, the time it takes effect and what changed, in each language. */
const paramsOf = (document: LegalDocument, entry: PublishedLegalVersion): NoticeParams => ({
  document,
  version: entry.version,
  effectiveAt: entry.effectiveAt.toISOString(),
  ...writtenIn(entry.summary)
})

/**
 * The key under which a version is told: the same each time, so that a person is told once. The time it was published is in it, so that a
 * version cancelled and published again under the same name is told again.
 */
const keyOf = (stage: string, document: LegalDocument, entry: PublishedLegalVersion): string =>
  `legal-${stage}-${document}-${entry.version}-${String(entry.publishedAt.getTime())}`

/**
 * The users are told that a new version of a legal page was published, and that one they were told of is cancelled (task I-154). A failure to tell is logged and never fails what the admin did.
 */
export class LegalChangeNotices {
  constructor(
    private readonly notices: Pick<Notices, 'tellAll'>,
    private readonly logger: Logger
  ) {}

  /** Every active account is told, once, by the channels it chose: the page, the summary of the changes and the time the version takes effect. */
  published(document: LegalDocument, entry: PublishedLegalVersion, email?: boolean): Promise<boolean> {
    return this.tell(NOTIFICATION_KIND.TermsChanged, 'published', document, entry, email)
  }

  /** Every active account is told that the version is cancelled and the texts in force stay. */
  cancelled(document: LegalDocument, entry: PublishedLegalVersion, email?: boolean): Promise<boolean> {
    return this.tell(NOTIFICATION_KIND.TermsChangeCancelled, 'cancelled', document, entry, email)
  }

  private async tell(
    kind: NotificationKind,
    stage: string,
    document: LegalDocument,
    entry: PublishedLegalVersion,
    email?: boolean
  ): Promise<boolean> {
    try {
      await this.notices.tellAll(kind, paramsOf(document, entry), keyOf(stage, document, entry), email)
      return true
    } catch (error) {
      this.logger.error({ error: String(error), kind, document }, 'The users could not be told of the legal version')
      return false
    }
  }
}
