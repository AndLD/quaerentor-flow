import { randomUUID } from 'node:crypto'
import {
  type AnswerReport,
  looksLikeSecret,
  type ReportStatus,
  SUPPORT_BOARD_LIMIT,
  type SupportReport,
  type SupportReportFilter,
  type SupportReportList,
  type SupportReportRow
} from '@quaerentor/contracts'
import { failed, type Clock, type Result, succeeded } from '@quaerentor/kernel'
import type { StoredAdminReport, StoredAdminReportRow, SupportAdminStore } from './support-admin-store.js'
import { pictureUrlOf, titleOf } from './reports.js'

/** The token of `SupportAdminReports` among the providers. */
export const SUPPORT_ADMIN_REPORTS = Symbol('SupportAdminReports')

/** Why an answer is not taken; the text is never said. */
export const ANSWER_FAILURE = { Secret: 'secret', NotFound: 'not_found' } as const
export type AnswerFailure = (typeof ANSWER_FAILURE)[keyof typeof ANSWER_FAILURE]

const rowOf = ({ firstText, createdAt, updatedAt, ...row }: StoredAdminReportRow): SupportReportRow => ({
  ...row,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
  title: titleOf(firstText)
})

const reportOf = (report: StoredAdminReport): SupportReport => ({
  ...rowOf(report),
  page: report.page,
  browser: report.browser,
  bot: report.bot,
  runId: report.runId,
  closedAt: report.closedAt?.toISOString() ?? null,
  messages: report.messages.map((message) => ({
    id: message.id,
    author: message.author,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
    pictures: [...message.pictures]
      .sort((a, b) => a.position - b.position)
      .map(({ key }) => ({ url: pictureUrlOf(key) }))
  }))
})

/**
 * What the admins do with a report (task 18.4, record 0010): read it with the account that sent it, answer it, and set its status. An answer and a status
 * each have one use case, here, so that what tells the user of them (task 18.6) starts in one place. An answer is the service's support's: no admin is named
 * in it, and the text, which is outside text and personal data, is never logged.
 */
export class SupportAdminReports {
  constructor(
    private readonly store: SupportAdminStore,
    private readonly clock: Clock,
    private readonly newId: () => string = randomUUID
  ) {}

  async list(filter: SupportReportFilter): Promise<SupportReportList> {
    return { reports: (await this.store.list({ ...filter, limit: SUPPORT_BOARD_LIMIT })).map(rowOf) }
  }

  async report(reportId: string): Promise<SupportReport | null> {
    const found = await this.store.find(reportId)
    return found === null ? null : reportOf(found)
  }

  /** Writes the answer of an admin; a text that looks like a key or a token is not taken. */
  async answer(
    adminId: string,
    reportId: string,
    { text }: AnswerReport
  ): Promise<Result<SupportReport, AnswerFailure>> {
    if (looksLikeSecret(text)) return failed(ANSWER_FAILURE.Secret)
    const written = await this.store.addAnswer(reportId, adminId, { id: this.newId(), text }, this.clock.now())
    if (!written) return failed(ANSWER_FAILURE.NotFound)
    return this.read(reportId)
  }

  /** Sets the status of a report; nothing is told of a report that is not there. */
  async setStatus(reportId: string, status: ReportStatus): Promise<Result<SupportReport, AnswerFailure>> {
    const before = await this.store.setStatus(reportId, status, this.clock.now())
    if (before === null) return failed(ANSWER_FAILURE.NotFound)
    return this.read(reportId)
  }

  private async read(reportId: string): Promise<Result<SupportReport, AnswerFailure>> {
    const report = await this.report(reportId)
    return report === null ? failed(ANSWER_FAILURE.NotFound) : succeeded(report)
  }
}
