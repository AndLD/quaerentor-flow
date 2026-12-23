import type { LegalDocument } from '@quaerentor/contracts'
import { type Logger, NOTIFICATION_KIND, type NoticeParams, type NotificationKind } from '@quaerentor/kernel'
import type { LegalVersionEntry } from '../../accounts/index.js'
import type { Notices } from '../../notifications/index.js'

/** What the users are told of a version: the page, the version, the time it takes effect and what changed, in each language. */
const paramsOf = (document: LegalDocument, entry: LegalVersionEntry): NoticeParams => ({
  document,
  version: entry.version,
  effectiveAt: entry.effectiveAt.toISOString(),
  uk: entry.summary?.uk ?? '',
  en: entry.summary?.en ?? ''
})

/**
 * The key under which a version is told: the same each time, so that a person is told once. The time it was published is in it, so that a
 * version cancelled and published again under the same name is told again.
 */
const keyOf = (stage: string, document: LegalDocument, entry: LegalVersionEntry): string =>
  `legal-${stage}-${document}-${entry.version}-${String(entry.publishedAt?.getTime() ?? 0)}`

/**
 * The users are told that a new version of a legal page was published, and that one they were told of is cancelled (task I-154). The first
 * version of each page is a content file and is told to nobody. A failure to tell is logged and never fails what the admin did.
 */
export class LegalChangeNotices {
  constructor(
    private readonly notices: Pick<Notices, 'tellAll'>,
    private readonly logger: Logger
  ) {}

  /** Every active account is told, once, by the channels it chose: the page, the summary of the changes and the time the version takes effect. */
  published(document: LegalDocument, entry: LegalVersionEntry): Promise<boolean> {
    return this.tell(NOTIFICATION_KIND.TermsChanged, 'published', document, entry)
  }

  /** Every active account is told that the version is cancelled and the texts in force stay. */
  cancelled(document: LegalDocument, entry: LegalVersionEntry): Promise<boolean> {
    return this.tell(NOTIFICATION_KIND.TermsChangeCancelled, 'cancelled', document, entry)
  }

  private async tell(
    kind: NotificationKind,
    stage: string,
    document: LegalDocument,
    entry: LegalVersionEntry
  ): Promise<boolean> {
    if (entry.publishedAt === null) return false
    try {
      await this.notices.tellAll(kind, paramsOf(document, entry), keyOf(stage, document, entry))
      return true
    } catch (error) {
      this.logger.error({ error: String(error), kind, document }, 'The users could not be told of the legal version')
      return false
    }
  }
}
