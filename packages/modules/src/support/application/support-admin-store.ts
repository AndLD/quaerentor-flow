import type { ReportAuthor, ReportKind, ReportStatus, SupportAccount } from '@quaerentor/contracts'
import type { StoredReportMessage } from './report-store.js'

/** A report in the admins' list: what the list shows, and the account that sent it. */
export interface StoredAdminReportRow {
  readonly id: string
  readonly kind: ReportKind
  readonly status: ReportStatus
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly firstText: string
  readonly lastAuthor: ReportAuthor
  readonly account: SupportAccount
}

/** A report for the admins: the list's row, its context and its whole conversation. */
export interface StoredAdminReport extends StoredAdminReportRow {
  readonly page: string
  readonly browser: string
  readonly bot: { readonly id: string; readonly name: string } | null
  readonly runId: string | null
  readonly closedAt: Date | null
  readonly messages: readonly StoredReportMessage[]
}

/** What the admins' list asks of the reports: a status and a kind, or all; the last changed first. */
export interface AdminReportQuery {
  readonly status?: ReportStatus
  readonly kind?: ReportKind
  readonly limit: number
}

/** The admins' side of the reports (task 18.4): unlike the user's store, it reads every user's report, which the permission of the route allows. */
export interface SupportAdminStore {
  list(query: AdminReportQuery): Promise<StoredAdminReportRow[]>
  find(reportId: string): Promise<StoredAdminReport | null>
  /** Writes an admin's answer, at `at`; false for no such report. The status is left as it is. */
  addAnswer(
    reportId: string,
    adminId: string,
    message: { readonly id: string; readonly text: string },
    at: Date
  ): Promise<boolean>
  /**
   * Sets the status at `at`: a closed one takes the time of its closing (the one it had, when it was closed already), an open one none. The status it had,
   * or nothing for no such report.
   */
  setStatus(reportId: string, status: ReportStatus, at: Date): Promise<ReportStatus | null>
}

/** The token of `SupportAdminStore` among the providers. */
export const SUPPORT_ADMIN_STORE = Symbol('SupportAdminStore')
