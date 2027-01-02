import { z } from 'zod'

// A user's report (record 0010, the specification's page on support): its kinds, its statuses and the rules the form and the admins keep. Task 18.1
// names them; task 18.2 adds the shapes of its routes here, and task 18.4 those of the admins' board.

/** The four kinds of the form "Report a problem": a question is anything else, or a request for information. */
export const REPORT_KIND = { Problem: 'problem', Idea: 'idea', Payment: 'payment', Question: 'question' } as const

export const reportKindSchema = z.enum(REPORT_KIND)
export type ReportKind = z.infer<typeof reportKindSchema>

/** The statuses of a report: an admin closes it as resolved or won't fix, and the user's message within the days of reopening makes it new again. */
export const REPORT_STATUS = {
  New: 'new',
  InProgress: 'in_progress',
  Resolved: 'resolved',
  WontFix: 'wont_fix'
} as const

export const reportStatusSchema = z.enum(REPORT_STATUS)
export type ReportStatus = z.infer<typeof reportStatusSchema>

/** The closed statuses, from which only the user's message within `reopenDays` brings a report back. */
export const CLOSED_REPORT_STATUSES: readonly ReportStatus[] = [REPORT_STATUS.Resolved, REPORT_STATUS.WontFix]

/** Who wrote a message of a report; kept when the author's account is erased, so the conversation still reads in turns. */
export const REPORT_AUTHOR = { User: 'user', Admin: 'admin' } as const

export const reportAuthorSchema = z.enum(REPORT_AUTHOR)
export type ReportAuthor = z.infer<typeof reportAuthorSchema>

/** The numbers of the specification: pictures in one message, the days a closed report may be opened again, new reports a day, the days of an answer. */
export const REPORT_RULES = { picturesPerMessage: 3, reopenDays: 14, reportsPerDay: 10, answerWorkingDays: 3 } as const
