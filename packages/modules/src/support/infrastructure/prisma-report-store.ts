import {
  REPORT_AUTHOR,
  REPORT_STATUS,
  reportAuthorSchema,
  reportKindSchema,
  reportStatusSchema
} from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import {
  type NewReport,
  type NewReportMessage,
  REPORT_WRITE,
  type ReportStore,
  type ReportWrite,
  type StoredReport,
  type StoredReportSummary
} from '../application/report-store.js'
import { isClosedReport } from '../domain/report-reopening.js'

type Transaction = Parameters<Parameters<Database['$transaction']>[0]>[0]

/** The reports in PostgreSQL. Every read names the user, so that a report of another is never in the rows a query returns. */
export class PrismaReportStore implements ReportStore {
  constructor(private readonly database: Database) {}

  countSince(userId: string, since: Date): Promise<number> {
    return this.database.supportReport.count({ where: { userId, createdAt: { gt: since } } })
  }

  async contextOf(
    userId: string,
    botId: string | null,
    runId: string | null
  ): Promise<{ botId: string | null; runId: string | null }> {
    const reachable = { OR: [{ userId }, { guests: { some: { userId } } }], deletedAt: null }
    if (runId !== null) {
      const run = await this.database.run.findFirst({
        where: { id: runId, bot: reachable },
        select: { id: true, botId: true }
      })
      if (run !== null) return { botId: run.botId, runId: run.id }
    }
    if (botId === null) return { botId: null, runId: null }
    const bot = await this.database.bot.findFirst({ where: { id: botId, ...reachable }, select: { id: true } })
    return { botId: bot?.id ?? null, runId: null }
  }

  create(report: NewReport, at: Date, limit: { readonly perDay: number; readonly since: Date }): Promise<ReportWrite> {
    return this.database.$transaction(async (transaction) => {
      await lockOf(transaction, report.userId)
      const began = await transaction.supportReport.count({
        where: { userId: report.userId, createdAt: { gt: limit.since } }
      })
      if (began >= limit.perDay) return REPORT_WRITE.Used
      await transaction.supportReport.create({
        data: {
          id: report.id,
          userId: report.userId,
          kind: report.kind,
          status: REPORT_STATUS.New,
          page: report.context.page,
          browser: report.context.browser,
          botId: report.context.botId,
          runId: report.context.runId,
          createdAt: at,
          updatedAt: at
        }
      })
      await writeMessage(transaction, report.id, report.userId, report.message, at)
      return REPORT_WRITE.Done
    })
  }

  addMessage(
    userId: string,
    reportId: string,
    message: NewReportMessage,
    at: Date,
    limits: { readonly perDay: number; readonly since: Date; readonly reopenSince: Date }
  ): Promise<ReportWrite> {
    return this.database.$transaction(async (transaction) => {
      await lockOf(transaction, userId)
      // The row is held, so that an admin who closes the report at this moment is either before this message or after it
      const held = await transaction.$queryRaw<{ status: string; closed_at: Date | null }[]>`
        select status, closed_at from support_reports where id = ${reportId}::uuid and user_id = ${userId}::uuid for update`
      const [report] = held
      if (report === undefined) return REPORT_WRITE.NotFound
      const status = reportStatusSchema.parse(report.status)
      if (isClosedReport(status) && (report.closed_at === null || report.closed_at < limits.reopenSince)) {
        return REPORT_WRITE.Closed
      }
      const written = await transaction.supportMessage.count({
        where: { author: REPORT_AUTHOR.User, authorId: userId, createdAt: { gt: limits.since } }
      })
      if (written >= limits.perDay) return REPORT_WRITE.Used
      await writeMessage(transaction, reportId, userId, message, at)
      // One more message of the user opens a closed report again, and brings any other report to the top of the board
      await transaction.supportReport.update({
        where: { id: reportId },
        data: isClosedReport(status) ? { status: REPORT_STATUS.New, closedAt: null, updatedAt: at } : { updatedAt: at }
      })
      return REPORT_WRITE.Done
    })
  }

  async list(userId: string): Promise<readonly StoredReportSummary[]> {
    const rows = await this.database.supportReport.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        kind: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        messages: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { author: true, text: true } }
      }
    })
    return rows.map(({ messages, kind, status, ...row }) => ({
      ...row,
      kind: reportKindSchema.parse(kind),
      status: reportStatusSchema.parse(status),
      firstText: messages[0]?.text ?? '',
      lastAuthor: reportAuthorSchema.parse(messages.at(-1)?.author ?? REPORT_AUTHOR.User)
    }))
  }

  async find(userId: string, reportId: string): Promise<StoredReport | null> {
    const row = await this.database.supportReport.findFirst({
      where: { id: reportId, userId },
      select: {
        id: true,
        kind: true,
        status: true,
        page: true,
        browser: true,
        botId: true,
        runId: true,
        createdAt: true,
        updatedAt: true,
        closedAt: true,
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
    return {
      ...row,
      kind: reportKindSchema.parse(row.kind),
      status: reportStatusSchema.parse(row.status),
      messages: row.messages.map((message) => ({ ...message, author: reportAuthorSchema.parse(message.author) }))
    }
  }

  async pictureOwnerOf(key: string): Promise<string | null> {
    const picture = await this.database.supportPicture.findUnique({
      where: { key },
      select: { message: { select: { report: { select: { userId: true } } } } }
    })
    return picture?.message.report.userId ?? null
  }
}

/** One writer of a user's reports and messages at a time, so that the counts of the limits and the write are one. */
async function lockOf(transaction: Transaction, userId: string): Promise<void> {
  await transaction.$executeRaw`select pg_advisory_xact_lock(hashtext(${`support-reports:${userId}`}))`
}

async function writeMessage(
  transaction: Transaction,
  reportId: string,
  userId: string,
  message: NewReportMessage,
  at: Date
): Promise<void> {
  await transaction.supportMessage.create({
    data: {
      id: message.id,
      reportId,
      author: REPORT_AUTHOR.User,
      authorId: userId,
      text: message.text,
      createdAt: at,
      pictures: { create: message.pictures.map(({ id, key, position }) => ({ id, key, position })) }
    }
  })
}
