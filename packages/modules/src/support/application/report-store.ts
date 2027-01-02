import {
  CLOSED_REPORT_STATUSES,
  type ReportAuthor,
  type ReportContext,
  type ReportKind,
  type ReportStatus
} from '@quaerentor/contracts'

/** Whether a status is one that an admin closed a report with. */
export const isClosedReport = (status: ReportStatus): boolean => CLOSED_REPORT_STATUSES.includes(status)

/** A picture of a message as the store keeps it: its key in the file storage, and its place in the message. */
export interface StoredReportPicture {
  readonly id: string
  readonly key: string
  readonly position: number
}

/** A message of a report as the store keeps it. */
export interface StoredReportMessage {
  readonly id: string
  readonly author: ReportAuthor
  readonly text: string
  readonly createdAt: Date
  readonly pictures: readonly StoredReportPicture[]
}

/** A report as the store keeps it, with its conversation in the order it was written. */
export interface StoredReport {
  readonly id: string
  readonly kind: ReportKind
  readonly status: ReportStatus
  readonly page: string
  readonly browser: string
  readonly botId: string | null
  readonly runId: string | null
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly closedAt: Date | null
  readonly messages: readonly StoredReportMessage[]
}

/** What the list needs of a report: no conversation, only the start of its first message and who wrote last. */
export interface StoredReportSummary {
  readonly id: string
  readonly kind: ReportKind
  readonly status: ReportStatus
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly firstText: string
  readonly lastAuthor: ReportAuthor
}

/** A new message to write: the id, the text, and the pictures already kept in the file storage. */
export interface NewReportMessage {
  readonly id: string
  readonly text: string
  readonly pictures: readonly StoredReportPicture[]
}

/** A new report to write, with its first message. */
export interface NewReport {
  readonly id: string
  readonly userId: string
  readonly kind: ReportKind
  readonly context: ReportContext
  readonly message: NewReportMessage
}

/** The outcome of a write that a limit or a state may refuse. */
export const REPORT_WRITE = { Done: 'done', Used: 'used', NotFound: 'not_found', Closed: 'closed' } as const
export type ReportWrite = (typeof REPORT_WRITE)[keyof typeof REPORT_WRITE]

/** The store of the users' reports: every read and write is of one user's own, so no call can reach another user's report. */
export interface ReportStore {
  /** How many reports the user began since `since`. */
  countSince(userId: string, since: Date): Promise<number>
  /**
   * What of the context the user may name: the bot and the run are theirs to report about (their own bot or one shared with them, and a run of it), and
   * what is not is left out. A run names its bot.
   */
  contextOf(
    userId: string,
    botId: string | null,
    runId: string | null
  ): Promise<{ botId: string | null; runId: string | null }>
  /** Writes the report, unless the user began `limit` reports since `since` already (`Used`); at `at`. */
  create(report: NewReport, at: Date, limit: { readonly perDay: number; readonly since: Date }): Promise<ReportWrite>
  /**
   * Writes the user's message to their report. A closed report is opened again (new, no closing) when it was closed since `reopenSince`, else `Closed`; a user who
   * wrote `perDay` messages since `since` gets `Used`; a report that is not the user's is `NotFound`.
   */
  addMessage(
    userId: string,
    reportId: string,
    message: NewReportMessage,
    at: Date,
    limits: { readonly perDay: number; readonly since: Date; readonly reopenSince: Date }
  ): Promise<ReportWrite>
  list(userId: string): Promise<readonly StoredReportSummary[]>
  /** The user's report, or nothing when it is not theirs. */
  find(userId: string, reportId: string): Promise<StoredReport | null>
  /**
   * Who may read the picture under a key: the user of its report. Nothing for a key that no picture has. The admins' right is the permission's, asked by the
   * route.
   */
  pictureOwnerOf(key: string): Promise<string | null>
}
