import { EMAIL_STATUS, type EmailStatus } from '@quaerentor/contracts'
import type { Clock, Email, EmailSender, Logger, Notice } from '@quaerentor/kernel'
import { EmailCounts } from '../../../src/notifications/application/email-counts.js'
import { EmailSwitches } from '../../../src/notifications/application/email-switches.js'
import type {
  EmailLogCursor,
  EmailLogRepository,
  SettledEmail,
  StoredEmail
} from '../../../src/notifications/application/email-log.js'
import type { EmailCountStore, StoredEmailCount } from '../../../src/notifications/application/email-counts.js'
import {
  DEFAULT_EMAIL_SETTINGS,
  type EmailSettingsStore,
  type StoredEmailSettings
} from '../../../src/notifications/application/email-switches.js'
import type { EmailRecipient, EmailRecipients } from '../../../src/notifications/application/email-recipients.js'

/** The log of the emails in memory. */
export class MemoryEmailLog implements EmailLogRepository {
  kept: StoredEmail[] = []

  add(email: StoredEmail): Promise<void> {
    this.kept.push(email)
    return Promise.resolve()
  }

  settle(messageId: string, status: EmailStatus, detail: string | null): Promise<SettledEmail> {
    const found = this.kept.findIndex((each) => each.messageId === messageId)
    const email = this.kept[found]
    if (email === undefined) return Promise.resolve({ known: false })
    const held =
      (status === EMAIL_STATUS.Delivered && email.status !== EMAIL_STATUS.Sent) ||
      (status !== EMAIL_STATUS.Delivered && email.status === EMAIL_STATUS.Complained)
    if (!held) this.kept[found] = { ...email, status, detail }
    return Promise.resolve({
      known: true,
      template: email.template,
      at: email.at,
      changed: !held && email.status !== status
    })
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

/** The settings of the emails in memory: the defaults until something is set. */
export class MemoryEmailSettings implements EmailSettingsStore {
  kept: StoredEmailSettings = DEFAULT_EMAIL_SETTINGS

  read(): Promise<StoredEmailSettings> {
    return Promise.resolve(this.kept)
  }

  update(change: Partial<StoredEmailSettings>): Promise<StoredEmailSettings> {
    this.kept = { ...this.kept, ...change }
    return Promise.resolve(this.kept)
  }
}

/** The count of the emails in memory. */
export class MemoryEmailCountStore implements EmailCountStore {
  rows: StoredEmailCount[] = []

  add(
    day: string,
    provider: string,
    kind: string,
    { sent = 0, bounced = 0, complained = 0 }: { sent?: number; bounced?: number; complained?: number }
  ): Promise<void> {
    const found = this.rows.findIndex((row) => row.day === day && row.provider === provider && row.kind === kind)
    const row = this.rows[found] ?? { day, provider, kind, sent: 0, bounced: 0, complained: 0 }
    const next = {
      ...row,
      sent: row.sent + sent,
      bounced: row.bounced + bounced,
      complained: row.complained + complained
    }
    if (found < 0) this.rows.push(next)
    else this.rows[found] = next
    return Promise.resolve()
  }

  sentBetween(provider: string, from: string, until: string): Promise<number> {
    return Promise.resolve(
      this.rows
        .filter((row) => row.provider === provider && row.day >= from && row.day < until)
        .reduce((sum, row) => sum + row.sent, 0)
    )
  }

  since(day: string): Promise<readonly StoredEmailCount[]> {
    return Promise.resolve(this.rows.filter((row) => row.day >= day))
  }
}

/** A sender that keeps what it was given. */
export class RecordingSender implements EmailSender {
  readonly sent: Email[] = []
  readonly provider = 'ses'
  private made = 0

  constructor(readonly delivers = true) {}

  send(email: Email): Promise<{ messageId: string | null }> {
    this.sent.push(email)
    return Promise.resolve({ messageId: `m${String(++this.made)}` })
  }
}

/** The switches and the count of the emails over memory, and what the admins were told of the count. */
export interface EmailControls {
  readonly settings: MemoryEmailSettings
  readonly countStore: MemoryEmailCountStore
  readonly switches: EmailSwitches
  readonly counts: EmailCounts
  readonly told: Notice[]
}

export function emailControls(logger: Logger, clock: Clock, provider = 'ses'): EmailControls {
  const settings = new MemoryEmailSettings()
  const countStore = new MemoryEmailCountStore()
  const switches = new EmailSwitches(settings, clock)
  const told: Notice[] = []
  const raised = new Set<string>()
  const counts = new EmailCounts(
    countStore,
    switches,
    {
      // Once for a name, as the alarms are
      raise: (name, notice) => {
        if (!raised.has(name)) {
          raised.add(name)
          told.push(notice)
        }
        return Promise.resolve()
      }
    },
    clock,
    logger,
    provider
  )
  return { settings, countStore, switches, counts, told }
}
