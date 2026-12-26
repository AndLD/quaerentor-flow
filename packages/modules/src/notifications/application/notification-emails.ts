import { EMAIL_TEMPLATE, type EmailJob } from '@quaerentor/contracts'
import {
  type EmailSender,
  GROUP_OF,
  isLockedNotification,
  type Logger,
  NOTIFICATION_CHANNEL,
  type NotificationKind
} from '@quaerentor/kernel'
import type { EmailLog } from './email-log.js'
import type { EmailRecipients } from './email-recipients.js'
import { renderEmail } from './email-render.js'
import { emailLanguageOf } from './email-titles.js'
import type { WhoWants } from './notification-choices.js'
import type { UnsubscribeLinks } from './unsubscribe-links.js'

export const NOTIFICATION_EMAILS = Symbol('NotificationEmails')

/** Sends the emails of the notifications (task 15.5), to those who have not switched them off. */
export class NotificationEmails {
  constructor(
    private readonly recipients: EmailRecipients,
    private readonly sender: EmailSender,
    private readonly log: EmailLog,
    private readonly links: UnsubscribeLinks,
    private readonly whoWants: WhoWants,
    private readonly siteUrl: string,
    private readonly logger: Logger
  ) {}

  /** Sends the email of a job: nothing when the person switched it off, or the account is gone. A failure of the sender is for the queue to try again. */
  async send({ userId, template, params }: EmailJob): Promise<void> {
    const isNotification = template !== EMAIL_TEMPLATE.Approval
    if (isNotification && (await this.whoWants([userId], template, NOTIFICATION_CHANNEL.Email)).length === 0) return
    const recipient = await this.recipients.find(userId)
    if (recipient === null) return
    const unsubscribe =
      isNotification && !isLockedNotification(template)
        ? this.unsubscribeOf(userId, template, recipient.language)
        : undefined
    const rendered = renderEmail({
      template,
      params,
      language: recipient.language,
      siteUrl: this.siteUrl,
      ...(unsubscribe && { unsubscribeUrl: unsubscribe.page })
    })
    const { messageId } = await this.sender.send({
      to: recipient.email,
      ...rendered,
      ...(unsubscribe && { unsubscribeUrl: unsubscribe.oneClick })
    })
    // What was only logged was not sent: the log of the admins holds what went out
    if (!this.sender.delivers) {
      this.logger.info({ template }, 'an email was not sent: the service has no sender yet')
      return
    }
    await this.log.record(userId, template, messageId)
  }

  private unsubscribeOf(userId: string, kind: NotificationKind, language: string): { page: string; oneClick: string } {
    const token = this.links.tokenOf(userId, GROUP_OF[kind])
    // The page asks in the person's language; the one-click address needs none
    return {
      page: this.links.pageUrl(token, emailLanguageOf(language)),
      oneClick: this.links.oneClickUrl(token)
    }
  }
}
