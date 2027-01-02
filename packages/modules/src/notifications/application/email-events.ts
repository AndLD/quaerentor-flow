import { EMAIL_STATUS, type EmailStatus } from '@quaerentor/contracts'
import { describeError, type Logger } from '@quaerentor/kernel'
import { z } from 'zod'
import type { EmailCounts } from './email-counts.js'
import type { EmailLog } from './email-log.js'
import type { EmailSwitches } from './email-switches.js'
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
    private readonly counts: Pick<EmailCounts, 'settled' | 'ofCode'>,
    private readonly switches: Pick<EmailSwitches, 'settings'>,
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
    const settled = await this.log.settle(event.data.mail.messageId, result.status, result.detail)
    if (settled.known) {
      if (settled.changed) await this.counts.settled(settled.template, result.status, settled.at)
      return true
    }
    // The pool sends its codes through the same configuration set: once an admin says so, an event of an email that the log does not know is one of them
    if (await this.codesAreCounted()) await this.counts.ofCode(result.status)
    else this.logger.warn({ status: result.status }, 'an email event named an email the log does not hold')
    return true
  }

  private async codesAreCounted(): Promise<boolean> {
    try {
      return (await this.switches.settings()).codesBySes
    } catch (error) {
      this.logger.error(
        { error: describeError(error) },
        'the settings of the emails could not be read: an event is not counted'
      )
      return false
    }
  }

  /** A refusal is logged by its reason alone: what was posted may be a forgery, so none of it is written. */
  private refuse(reason: SnsRefusal): false {
    this.logger.warn({ reason }, 'a post to the route of the email events was refused')
    return false
  }
}
