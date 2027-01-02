import type { EmailSender } from '@quaerentor/kernel'

/** The sender until Amazon SES is set (16.7): it takes the email and sends nothing, and keeps no address and no text anywhere. */
export class LoggedEmailSender implements EmailSender {
  readonly provider = 'none'
  readonly delivers = false

  send(): Promise<{ messageId: null }> {
    return Promise.resolve({ messageId: null })
  }
}
