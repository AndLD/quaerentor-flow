import { z } from 'zod'

export * from './report-secrets.js'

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

/**
 * The numbers of the specification: pictures in one message, the days a closed report may be opened again, new reports a day, the days of an answer, and
 * (beside the specification, so that no one fills the storage) the messages a user writes in a day, all reports together.
 */
export const REPORT_RULES = {
  picturesPerMessage: 3,
  reopenDays: 14,
  reportsPerDay: 10,
  answerWorkingDays: 3,
  messagesPerDay: 30
} as const

/** The longest text of a report or of a message, in characters. */
export const REPORT_TEXT_MAX = 4000

/** The longest browser's name that goes with a report, and the longest page's path. */
const BROWSER_MAX = 200
const PAGE_MAX = 300

/** The folder of the pictures of the reports in the file storage, beside the avatars' and the bots'. */
export const REPORT_PICTURE_FOLDER = 'support'

const pictureSchema = z
  .string()
  .min(1)
  .max(100_000)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/)

const textSchema = z.string().trim().min(1).max(REPORT_TEXT_MAX)

/** What goes with a report, as the form lists it before it is sent: the page (a path, never a query or an address), the browser, and the bot and the run where there are some. */
export const reportContextSchema = z.strictObject({
  page: z
    .string()
    .max(PAGE_MAX)
    .regex(/^\/[\w.~%!$&'()*+,;=:@/-]*$/),
  browser: z.string().trim().max(BROWSER_MAX),
  botId: z.uuid().nullable(),
  runId: z.uuid().nullable()
})
export type ReportContext = z.infer<typeof reportContextSchema>

/** A new report: its kind, its text, up to three pictures (JPEGs in base64, as an avatar is sent) and its context. */
export const createReportSchema = z.strictObject({
  kind: reportKindSchema,
  text: textSchema,
  pictures: z.array(pictureSchema).max(REPORT_RULES.picturesPerMessage),
  context: reportContextSchema
})
export type CreateReport = z.infer<typeof createReportSchema>

/** One more message of the user to a report: the way to answer, and to open a closed report again within its days. */
export const createReportMessageSchema = z.strictObject({
  text: textSchema,
  pictures: z.array(pictureSchema).max(REPORT_RULES.picturesPerMessage)
})
export type CreateReportMessage = z.infer<typeof createReportMessageSchema>

/** A picture of a message, by the address that the service serves it at: only the report's user and the admins of support may open it. */
export const reportPictureSchema = z.object({ url: z.string() })

/** A message of a report; the admins are never named, only said to be the service's support. */
export const reportMessageSchema = z.object({
  id: z.uuid(),
  author: reportAuthorSchema,
  text: z.string(),
  createdAt: z.iso.datetime(),
  pictures: z.array(reportPictureSchema)
})
export type ReportMessage = z.infer<typeof reportMessageSchema>

/** A report in the list "My reports": what it is, how it stands, and the start of what was written. */
export const reportSummarySchema = z.object({
  id: z.uuid(),
  kind: reportKindSchema,
  status: reportStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The start of the first message, for the list. */
  title: z.string(),
  /** Whether the last message is an admin's, that is, an answer is there to read. */
  answered: z.boolean()
})
export type ReportSummary = z.infer<typeof reportSummarySchema>

export const reportListSchema = z.object({ reports: z.array(reportSummarySchema) })
export type ReportList = z.infer<typeof reportListSchema>

/** A report with its conversation and its context. */
export const reportSchema = reportSummarySchema.extend({
  page: z.string(),
  browser: z.string(),
  botId: z.uuid().nullable(),
  runId: z.uuid().nullable(),
  closedAt: z.iso.datetime().nullable(),
  /** Until when a closed report may be opened again by one more message; none while it is open or once the days are gone. */
  reopenableUntil: z.iso.datetime().nullable(),
  messages: z.array(reportMessageSchema)
})
export type Report = z.infer<typeof reportSchema>

/** What the form needs to know before the person writes: the new reports left in the window, and whether pictures can be kept at all. */
export const reportAllowanceSchema = z.object({
  left: z.number().int().min(0),
  limit: z.number().int().min(1),
  pictures: z.boolean()
})
export type ReportAllowance = z.infer<typeof reportAllowanceSchema>
