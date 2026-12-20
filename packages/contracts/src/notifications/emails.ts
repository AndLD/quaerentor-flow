import { NOTIFICATION_KIND } from '@quaerentor/kernel/terms'
import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'

/** The emails that are not a notification: the approval of a person of the waiting list. */
export const EMAIL_TEMPLATE = { Approval: 'approval' } as const

/** An email to send (task 15.5): the user's id and what the event named, never an address or a text; the API alone holds the sender. */
export const emailJobSchema = z.object({
  userId: z.uuid(),
  template: z.union([z.enum(NOTIFICATION_KIND), z.enum(EMAIL_TEMPLATE)]),
  params: z.record(z.string(), z.union([z.string(), z.number()])).default({})
})
export type EmailJob = z.infer<typeof emailJobSchema>

export const emailQueue: QueueDefinition<EmailJob> = {
  name: 'emails',
  parse: (value) => emailJobSchema.parse(value)
}

/** What became of an email in the log of the admins. */
export const EMAIL_STATUS = {
  Sent: 'sent',
  Delivered: 'delivered',
  Bounced: 'bounced',
  Complained: 'complained'
} as const
export const emailStatusSchema = z.enum(EMAIL_STATUS)
export type EmailStatus = z.infer<typeof emailStatusSchema>

export const emailLogEntrySchema = z.object({
  id: z.uuid(),
  at: z.iso.datetime(),
  /** The user it was sent to, or none once the account was erased. */
  userId: z.uuid().nullable(),
  template: z.string(),
  status: emailStatusSchema,
  /** Why it bounced, in the provider's words: no address and no text of the email. */
  detail: z.string().nullable()
})
export type EmailLogEntry = z.infer<typeof emailLogEntrySchema>

export const emailLogSearchSchema = z.object({
  status: emailStatusSchema.optional(),
  after: z.object({ at: z.iso.datetime(), id: z.uuid() }).optional()
})
export type EmailLogSearch = z.infer<typeof emailLogSearchSchema>

export const emailLogListSchema = z.object({
  entries: z.array(emailLogEntrySchema),
  next: z.object({ at: z.iso.datetime(), id: z.uuid() }).nullable()
})
export type EmailLogList = z.infer<typeof emailLogListSchema>

/** The token of an unsubscribe link, in the address of the link or in the body of the page's call. */
export const unsubscribeSchema = z.object({ token: z.string().min(1).max(2000) })
export type Unsubscribe = z.infer<typeof unsubscribeSchema>

/** What an unsubscribe switched off: the group, so that the page can say which. */
export const unsubscribedSchema = z.object({ group: z.string() })
export type Unsubscribed = z.infer<typeof unsubscribedSchema>
