import { EMAIL_STATUS, type EmailStatus } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import { z } from 'zod'
import type { EmailLog } from './email-log.js'
import { isSnsConfirmationUrl, type SnsRefusal, type SnsVerifier } from './sns-messages.js'

export const EMAIL_EVENTS = Symbol('EmailEvents')

/** What SES says of an email it was given: through a configuration set (`eventType`) or an identity's own notices (`notificationType`). */
const eventSchema = z.object({
  eventType: z.string().optional(),
  notificationType: z.string().optional(),
  mail: z.object({ messageId: z.string() }),
  bounce: z.object({ bounceType: z.string().optional(), bounceSubType: z.string().optional() }).optional(),
  complaint: z.object({ complaintFeedbackType: z.string().optional() }).optional()
})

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
    private readonly verifier: SnsVerifier,
    private readonly confirm: (url: string) => Promise<void>,
    private readonly logger: Logger
  ) {}

  /**
   * Takes what SNS posted and says whether it was taken: a message whose signature, certificate or topic does not hold is refused (I-180), and what
   * is a genuine message that is not an event of a known email is taken and ignored.
   */
  async take(body: string): Promise<boolean> {
    let raw: unknown
    try {
      raw = JSON.parse(body)
    } catch {
      return this.refuse('not-json')
    }
    const verdict = await this.verifier.verify(raw)
    if (!verdict.ok) return this.refuse(verdict.reason)
    const { Type, Message, SubscribeURL } = verdict.message
    if (Type === 'SubscriptionConfirmation') {
      if (SubscribeURL === undefined || !isSnsConfirmationUrl(SubscribeURL)) return this.refuse('subscribe-url')
      await this.confirm(SubscribeURL)
      return true
    }
    if (Type !== 'Notification') return true
    let inner: unknown
    try {
      inner = JSON.parse(Message)
    } catch {
      return true
    }
    const event = eventSchema.safeParse(inner)
    const result = event.success ? statusOf(event.data) : null
    if (!event.success || result === null) return true
    if (!(await this.log.settle(event.data.mail.messageId, result.status, result.detail)))
      this.logger.warn({ status: result.status }, 'an email event named an email the log does not hold')
    return true
  }

  /** A refusal is logged by its reason alone: what was posted may be a forgery, so none of it is written. */
  private refuse(reason: SnsRefusal): false {
    this.logger.warn({ reason }, 'a post to the route of the email events was refused')
    return false
  }
}
