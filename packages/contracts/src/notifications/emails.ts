import { NOTIFICATION_KIND } from '@quaerentor/kernel/terms'
import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { type BotInvitationJob, botInvitationJobSchema } from '../bots/bot-invitation.js'

/** The emails that are not a notification: the approval of a person of the waiting list. */
export const EMAIL_TEMPLATE = { Approval: 'approval' } as const

/** An email to send (task 15.5): the user's id and what the event named, never an address or a text; the API alone holds the sender. */
export const emailJobSchema = z.object({
  userId: z.uuid(),
  template: z.union([z.enum(NOTIFICATION_KIND), z.enum(EMAIL_TEMPLATE)]),
  params: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  /** What the sending chose of its email (the box "Also by email", I-253): true sends it whatever the switch of its group says, false sends none; none follows the switch. */
  byEmail: z.boolean().optional()
})
export type EmailJob = z.infer<typeof emailJobSchema>

export const emailQueue: QueueDefinition<EmailJob> = {
  name: 'emails',
  parse: (value) => emailJobSchema.parse(value)
}

/**
 * The tries of every email (I-228), named once: a failure of the sender that passes (no answer from SES, too many requests, an error of its side)
 * is tried again over about an hour, the first wait of two minutes doubling (2, 4, 8, 16 and 32 minutes). No place that sends an email names
 * its own: it takes `emailSendOptions`, so that none can leave the tries out.
 */
export const EMAIL_RETRY = { attempts: 6, backoffMs: 120_000 } as const

/** The options of a job of the email queue: its id, which has no colon, and the tries of every email. */
export const emailSendOptions = (id: string): { id: string; retry: typeof EMAIL_RETRY } => ({
  id: id.replaceAll(':', '-'),
  retry: EMAIL_RETRY
})

/** The invitation of a person to a bot, which is emailed to its address and not to a user (task 22.3): the invitation's id alone is in the job. */
export const botInvitationEmailQueue: QueueDefinition<BotInvitationJob> = {
  name: 'bot-invitation-emails',
  parse: (value) => botInvitationJobSchema.parse(value)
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
