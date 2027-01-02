import {
  REPORT_AUTHOR,
  reportAuthorSchema,
  reportKindSchema,
  type ReportStatus,
  reportStatusSchema
} from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { isClosedReport } from '../application/report-store.js'
import type {
  AdminReportQuery,
  StoredAdminReport,
  StoredAdminReportRow,
  SupportAdminStore
} from '../application/support-admin-store.js'

const ACCOUNT = { select: { id: true, email: true, name: true } } as const

/** The admins' side of the reports in PostgreSQL: every user's, for the routes that the permissions of the support guard. */
export class PrismaSupportAdminStore implements SupportAdminStore {
  constructor(private readonly database: Database) {}

  async list({ status, kind, limit }: AdminReportQuery): Promise<StoredAdminReportRow[]> {
    const rows = await this.database.supportReport.findMany({
      where: { ...(status !== undefined && { status }), ...(kind !== undefined && { kind }) },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: limit,
      select: {
        id: true,
        kind: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        user: ACCOUNT,
        messages: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { author: true, text: true } }
      }
    })
    return rows.map(({ user, messages, kind: rowKind, status: rowStatus, ...row }) => ({
      ...row,
      kind: reportKindSchema.parse(rowKind),
      status: reportStatusSchema.parse(rowStatus),
      account: user,
      firstText: messages[0]?.text ?? '',
      lastAuthor: reportAuthorSchema.parse(messages.at(-1)?.author ?? REPORT_AUTHOR.User)
    }))
  }

  async find(reportId: string): Promise<StoredAdminReport | null> {
    const row = await this.database.supportReport.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        kind: true,
        status: true,
        page: true,
        browser: true,
        runId: true,
        createdAt: true,
        updatedAt: true,
        closedAt: true,
        user: ACCOUNT,
        bot: { select: { id: true, name: true } },
        messages: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            author: true,
            text: true,
            createdAt: true,
            pictures: { orderBy: { position: 'asc' }, select: { id: true, key: true, position: true } }
          }
        }
      }
    })
    if (row === null) return null
    const { user, messages, kind, status, ...rest } = row
    return {
      ...rest,
      kind: reportKindSchema.parse(kind),
      status: reportStatusSchema.parse(status),
      account: user,
      firstText: messages[0]?.text ?? '',
      lastAuthor: reportAuthorSchema.parse(messages.at(-1)?.author ?? REPORT_AUTHOR.User),
      messages: messages.map((message) => ({ ...message, author: reportAuthorSchema.parse(message.author) }))
    }
  }

  async addAnswer(
    reportId: string,
    adminId: string,
    message: { readonly id: string; readonly text: string },
    at: Date
  ): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      const moved = await transaction.supportReport.updateMany({ where: { id: reportId }, data: { updatedAt: at } })
      if (moved.count === 0) return false
      await transaction.supportMessage.create({
        data: {
          id: message.id,
          reportId,
          author: REPORT_AUTHOR.Admin,
          authorId: adminId,
          text: message.text,
          createdAt: at
        }
      })
      return true
    })
  }

  setStatus(reportId: string, status: ReportStatus, at: Date): Promise<ReportStatus | null> {
    return this.database.$transaction(async (transaction) => {
      // The row is held from the read, so that a user's message that opens the report is either before this change or after it
      const [current] = await transaction.$queryRaw<{ status: string; closed_at: Date | null }[]>`
        select status, closed_at from support_reports where id = ${reportId}::uuid for update`
      if (current === undefined) return null
      await transaction.supportReport.update({
        where: { id: reportId },
        data: { status, updatedAt: at, closedAt: isClosedReport(status) ? (current.closed_at ?? at) : null }
      })
      return reportStatusSchema.parse(current.status)
    })
  }
}
