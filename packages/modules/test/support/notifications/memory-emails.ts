import { EMAIL_STATUS, type EmailStatus } from '@quaerentor/contracts'
import type { Email, EmailSender } from '@quaerentor/kernel'
import type {
  EmailLogCursor,
  EmailLogRepository,
  StoredEmail
} from '../../../src/notifications/application/email-log.js'
import type { EmailRecipient, EmailRecipients } from '../../../src/notifications/application/email-recipients.js'

/** The log of the emails in memory. */
export class MemoryEmailLog implements EmailLogRepository {
  kept: StoredEmail[] = []

  add(email: StoredEmail): Promise<void> {
    this.kept.push(email)
    return Promise.resolve()
  }

  settle(messageId: string, status: EmailStatus, detail: string | null): Promise<boolean> {
    const found = this.kept.findIndex((each) => each.messageId === messageId)
    const email = this.kept[found]
    if (email === undefined || (status === EMAIL_STATUS.Delivered && email.status !== EMAIL_STATUS.Sent))
      return Promise.resolve(false)
    this.kept[found] = { ...email, status, detail }
    return Promise.resolve(true)
  }

  page(status: EmailStatus | undefined, size: number, after?: EmailLogCursor): Promise<readonly StoredEmail[]> {
    return Promise.resolve(
      this.kept
        .filter(
          (each) => (status === undefined || each.status === status) && (after === undefined || each.at < after.at)
        )
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, size)
    )
  }
}

/** Whom the emails go to, by the user's id. */
export class MemoryRecipients implements EmailRecipients {
  constructor(private readonly people: Readonly<Record<string, EmailRecipient>>) {}

  find(userId: string): Promise<EmailRecipient | null> {
    return Promise.resolve(this.people[userId] ?? null)
  }
}

/** A sender that keeps what it was given. */
export class RecordingSender implements EmailSender {
  readonly sent: Email[] = []
  private made = 0

  constructor(readonly delivers = true) {}

  send(email: Email): Promise<{ messageId: string | null }> {
    this.sent.push(email)
    return Promise.resolve({ messageId: `m${String(++this.made)}` })
  }
}
