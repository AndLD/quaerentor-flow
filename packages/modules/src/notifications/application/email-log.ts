import type { EmailLogEntry, EmailStatus } from '@quaerentor/contracts'
import { EMAIL_STATUS } from '@quaerentor/contracts'

export const EMAIL_LOG = Symbol('EmailLog')

export interface StoredEmail {
  readonly id: string
  readonly userId: string | null
  readonly template: string
  readonly status: EmailStatus
  readonly messageId: string | null
  readonly detail: string | null
  readonly at: Date
}

export interface EmailLogCursor {
  readonly at: Date
  readonly id: string
}

/**
 * What became of the provider's word about an email: the log does not know it (the codes of the accounts, which the user pool sends, are such), or it does,
 * with its kind and the time it was sent, and whether the word changed its status. A bounce or a complaint is never taken back by a delivery, and the
 * same word twice changes nothing the second time.
 */
export type SettledEmail =
  | { readonly known: false }
  | { readonly known: true; readonly template: string; readonly at: Date; readonly changed: boolean }

export interface EmailLogRepository {
  add(email: StoredEmail): Promise<void>
  /** Gives the email of the provider's id its new status, and says what it was. */
  settle(messageId: string, status: EmailStatus, detail: string | null): Promise<SettledEmail>
  /** The newest first, at most `size`, older than `after`. */
  page(status: EmailStatus | undefined, size: number, after?: EmailLogCursor): Promise<readonly StoredEmail[]>
}

export const EMAIL_LOG_PAGE_SIZE = 50

export interface EmailLogPage {
  readonly entries: readonly EmailLogEntry[]
  readonly next: EmailLogCursor | null
}

/** The log of the emails the service sent, and what became of them (task 15.5): for the admins with `emails.view`. */
export class EmailLog {
  constructor(
    private readonly repository: EmailLogRepository,
    private readonly clock: { now(): Date },
    private readonly newId: () => string
  ) {}

  /** Keeps an email the sender took. */
  record(userId: string | null, template: string, messageId: string | null): Promise<void> {
    return this.repository.add({
      id: this.newId(),
      userId,
      template,
      status: EMAIL_STATUS.Sent,
      messageId,
      detail: null,
      at: this.clock.now()
    })
  }

  /** What the provider says of an email it sent: delivered, bounced or complained of. */
  settle(messageId: string, status: EmailStatus, detail: string | null): Promise<SettledEmail> {
    return this.repository.settle(messageId, status, detail)
  }

  async search(status: EmailStatus | undefined, after?: EmailLogCursor): Promise<EmailLogPage> {
    const found = await this.repository.page(status, EMAIL_LOG_PAGE_SIZE + 1, after)
    const items = found.slice(0, EMAIL_LOG_PAGE_SIZE)
    const last = items.at(-1)
    return {
      entries: items.map(({ id, at, userId, template, status: of, detail }) => ({
        id,
        at: at.toISOString(),
        userId,
        template,
        status: of,
        detail
      })),
      next: found.length > items.length && last !== undefined ? { at: last.at, id: last.id } : null
    }
  }
}
