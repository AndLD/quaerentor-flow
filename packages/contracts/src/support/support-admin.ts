import { z } from 'zod'
import {
  incidentCleanupSchema,
  incidentSeveritySchema,
  incidentSourceSchema,
  incidentStatusSchema
} from './incidents.js'
import {
  REPORT_TEXT_MAX,
  reportAuthorSchema,
  reportKindSchema,
  reportMessageSchema,
  reportStatusSchema
} from './reports.js'

// The admins' board of support (record 0010, task 18.4): the reports with their conversations, and the incidents, read with `support.view` and changed
// with `support.manage`. The admins are never named to the user, so nothing here is sent to one.

/** The most rows the board lists at once: the newest changed first, so that an old one is found by its filter. */
export const SUPPORT_BOARD_LIMIT = 100

/** The most users and bots an incident lists of those it hit. */
export const INCIDENT_REACH_LIMIT = 50

/** The account that sent a report, as the admins with the permission read it. */
export const supportAccountSchema = z.object({
  id: z.uuid(),
  email: z.string().nullable(),
  name: z.string().nullable()
})
export type SupportAccount = z.infer<typeof supportAccountSchema>

/** The filter of the list of reports: a status and a kind, or all. */
export const supportReportFilterSchema = z.strictObject({
  status: reportStatusSchema.optional(),
  kind: reportKindSchema.optional()
})
export type SupportReportFilter = z.infer<typeof supportReportFilterSchema>

/** A report in the admins' list: who sent it, what it is, how it stands, the start of what was written, and who wrote last. */
export const supportReportRowSchema = z.object({
  id: z.uuid(),
  kind: reportKindSchema,
  status: reportStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  title: z.string(),
  lastAuthor: reportAuthorSchema,
  account: supportAccountSchema
})
export type SupportReportRow = z.infer<typeof supportReportRowSchema>

export const supportReportListSchema = z.object({ reports: z.array(supportReportRowSchema) })
export type SupportReportList = z.infer<typeof supportReportListSchema>

/** A report with its conversation, its pictures, its context and the account that sent it. */
export const supportReportSchema = supportReportRowSchema.extend({
  page: z.string(),
  browser: z.string(),
  bot: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  runId: z.uuid().nullable(),
  closedAt: z.iso.datetime().nullable(),
  messages: z.array(reportMessageSchema)
})
export type SupportReport = z.infer<typeof supportReportSchema>

/** An admin's answer: text only, never a key or a token. The user reads it as the service's support. */
export const answerReportSchema = z.strictObject({
  text: z.string().trim().min(1).max(REPORT_TEXT_MAX),
  /** The status to set with the answer: the user is told of both once. */
  status: reportStatusSchema.optional()
})
export type AnswerReport = z.infer<typeof answerReportSchema>

export const setReportStatusSchema = z.strictObject({ status: reportStatusSchema })
export type SetReportStatus = z.infer<typeof setReportStatusSchema>

/** The filter of the list of incidents: a status and a severity, or all. */
export const supportIncidentFilterSchema = z.strictObject({
  status: incidentStatusSchema.optional(),
  severity: incidentSeveritySchema.optional()
})
export type SupportIncidentFilter = z.infer<typeof supportIncidentFilterSchema>

/** An incident as the board lists it, with its counter, its first and last time and what it reached. */
export const supportIncidentRowSchema = z.object({
  id: z.uuid(),
  source: incidentSourceSchema,
  kind: z.string(),
  place: z.string(),
  status: incidentStatusSchema,
  severity: incidentSeveritySchema,
  /** Whether an admin set the severity, so that the rules leave it alone. */
  severityByHand: z.boolean(),
  count: z.number().int(),
  firstAt: z.iso.datetime(),
  lastAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  /** The id of the EVENT that Sentry has of its first failure; none while Sentry is off. */
  sentryIssue: z.string().nullable(),
  users: z.number().int(),
  bots: z.number().int()
})
export type SupportIncidentRow = z.infer<typeof supportIncidentRowSchema>

export const supportIncidentListSchema = z.object({ incidents: z.array(supportIncidentRowSchema) })
export type SupportIncidentList = z.infer<typeof supportIncidentListSchema>

/** One user and bot that an incident hit, the last time, for the link to them. */
export const incidentReachSchema = z.object({
  user: supportAccountSchema,
  bot: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  firstAt: z.iso.datetime(),
  lastAt: z.iso.datetime()
})
export type IncidentReach = z.infer<typeof incidentReachSchema>

export const supportIncidentSchema = supportIncidentRowSchema.extend({ reach: z.array(incidentReachSchema) })
export type SupportIncident = z.infer<typeof supportIncidentSchema>

export const setIncidentSeveritySchema = z.strictObject({ severity: incidentSeveritySchema })
export type SetIncidentSeverity = z.infer<typeof setIncidentSeveritySchema>

export { incidentCleanupSchema }
