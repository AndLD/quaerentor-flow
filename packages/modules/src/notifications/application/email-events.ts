import { EMAIL_STATUS, type EmailStatus } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import { z } from 'zod'
import type { EmailLog } from './email-log.js'

export const EMAIL_EVENTS = Symbol('EmailEvents')

/** What SNS posts to an address: a notice that wants the address confirmed, or a message with the provider's event in it. */
const snsSchema = z.object({ Type: z.string(), Message: z.string().optional(), SubscribeURL: z.string().optional() })

/** What SES says of an email it was given: through a configuration set (`eventType`) or an identity's own notices (`notificationType`). */
const eventSchema = z.object({
  eventType: z.string().optional(),
  notificationType: z.string().optional(),
  mail: z.object({ messageId: z.string() }),
  bounce: z.object({ bounceType: z.string().optional(), bounceSubType: z.string().optional() }).optional(),
  complaint: z.object({ complaintFeedbackType: z.string().optional() }).optional()
})

/** Only SNS's own address confirms a subscription: a message cannot make the service call another. */
const CONFIRMATION_URL = /^https:\/\/sns\.[a-z]{2}(?:-[a-z]+)+-\d\.amazonaws\.com(?:\.cn)?\//

/** The provider's words for what became of an email: no address, never. */
function statusOf(event: z.infer<typeof eventSchema>): { status: EmailStatus; detail: string | null } | null {
  switch (event.eventType ?? event.notificationType) {
    case 'Bounce':
      return {
        status: EMAIL_STATUS.Bounced,
        detail: [event.bounce?.bounceType, event.bounce?.bounceSubType].filter(Boolean).join(' ') || null
      }
    case 'Complaint':
      return { status: EMAIL_STATUS.Complained, detail: event.complaint?.complaintFeedbackType ?? null }
    case 'Delivery':
      return { status: EMAIL_STATUS.Delivered, detail: null }
    default:
      return null
  }
}

/** The bounces, complaints and deliveries that SES tells by SNS, which fill the log of the emails (task 15.5). */
export class EmailEvents {
  constructor(
    private readonly log: EmailLog,
    private readonly confirm: (url: string) => Promise<void>,
    private readonly logger: Logger
  ) {}

  /** Takes what SNS posted; what is not an event of a known email is ignored. */
  async take(body: string): Promise<void> {
    let raw: unknown
    try {
      raw = JSON.parse(body)
    } catch {
      return
    }
    const message = snsSchema.safeParse(raw)
    if (!message.success) return
    const { Type, Message, SubscribeURL } = message.data
    if (Type === 'SubscriptionConfirmation' && SubscribeURL !== undefined && CONFIRMATION_URL.test(SubscribeURL)) {
      await this.confirm(SubscribeURL)
      return
    }
    if (Type !== 'Notification' || Message === undefined) return
    let inner: unknown
    try {
      inner = JSON.parse(Message)
    } catch {
      return
    }
    const event = eventSchema.safeParse(inner)
    const result = event.success ? statusOf(event.data) : null
    if (!event.success || result === null) return
    if (!(await this.log.settle(event.data.mail.messageId, result.status, result.detail)))
      this.logger.warn({ status: result.status }, 'an email event named an email the log does not hold')
  }
}
