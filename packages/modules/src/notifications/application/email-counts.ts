import {
  type EmailCount,
  type EmailCountKind,
  type EmailCountMonth,
  EMAIL_STATUS,
  type EmailStatus,
  OTHER_EMAIL_KIND
} from '@quaerentor/contracts'
import { type Clock, describeError, type Logger, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import type { EmailSwitches } from './email-switches.js'

/** One row of the count: a day of a provider and a kind, with no person in it. */
export interface StoredEmailCount {
  /** The day, in UTC, as `2027-01-31`. */
  readonly day: string
  readonly provider: string
  readonly kind: string
  readonly sent: number
  readonly bounced: number
  readonly complained: number
}

export interface EmailCountStore {
  /** Adds one to the counts of the day, provider and kind, making the row when there is none. */
  add(
    day: string,
    provider: string,
    kind: string,
    by: { sent?: number; bounced?: number; complained?: number }
  ): Promise<void>
  /** The emails given to the provider from the day on (inclusive) to the day before `until`. */
  sentBetween(provider: string, from: string, until: string): Promise<number>
  /** Every row from the day on. */
  since(day: string): Promise<readonly StoredEmailCount[]>
}

/** The token of `EmailCounts` among the providers. */
export const EMAIL_COUNTS = Symbol('EmailCounts')

/** How many months are counted: the month of now and the twelve before. */
export const EMAIL_COUNT_MONTHS = 13

const PRICE_SCALE = 10_000
const PER = 1000

const dayOf = (at: Date): string => at.toISOString().slice(0, 10)
const monthOf = (at: Date): string => at.toISOString().slice(0, 7)
const firstDayOf = (month: string): string => `${month}-01`

/** The month after `month` (`2027-12` gives `2028-01`). */
function nextMonth(month: string): string {
  const [year = 0, number = 0] = month.split('-').map(Number)
  return number === 12 ? `${String(year + 1)}-01` : `${String(year)}-${String(number + 1).padStart(2, '0')}`
}

/** The cost of a number of emails by the price of 1,000, in US dollars, to the hundredth of a cent. */
const costOf = (emails: number, pricePer1000E4: number): number =>
  Math.round((emails * pricePer1000E4) / PER) / PRICE_SCALE

/**
 * The count of the emails by day, provider and kind (I-253): what was given to the provider, and what bounced or was complained of. It is kept as sums with no
 * person in them, apart from the log, so that the clean-up of the log and the erasure of an account do not lower it. A try that the provider refused is never
 * added (the caller adds after the provider took the email), and a change of the provider begins a count of its own (the provider is a part of the key). The
 * admins are told once in a month, when the count of the month passes the number an admin set.
 */
export class EmailCounts {
  constructor(
    private readonly store: EmailCountStore,
    private readonly switches: Pick<EmailSwitches, 'settings'>,
    private readonly notifier: Pick<Notifier, 'raise'>,
    private readonly clock: Clock,
    private readonly logger: Logger,
    /** The provider of now: the sender's name. */
    readonly provider: string
  ) {}

  /** Counts an email that the provider took, at the time it was given. Never throws: a count that fails is logged, and the email is out all the same. */
  async sent(kind: string, at: Date = this.clock.now()): Promise<void> {
    try {
      await this.store.add(dayOf(at), this.provider, kind, { sent: 1 })
      await this.warn(at)
    } catch (error) {
      this.logger.error(
        { kind, error: describeError(error) },
        'an email was sent, and the count of the emails did not take it'
      )
    }
  }

  /** What the provider says of an email that the log knows: it bounced or was complained of, counted on the day the email was sent. */
  async settled(kind: string, status: EmailStatus, sentAt: Date): Promise<void> {
    await this.bounce(kind, status, sentAt, false)
  }

  /**
   * What the provider says of an email that the log does not know: the codes of the accounts, which the user pool sends through the same configuration set. A
   * delivery and a bounce say that the provider took one; a complaint comes after a delivery, and only adds to what was complained of.
   */
  async ofCode(status: EmailStatus): Promise<void> {
    await this.bounce(OTHER_EMAIL_KIND.Codes, status, this.clock.now(), status !== EMAIL_STATUS.Complained)
  }

  /** The count of the emails of the months, the newest first, with the estimate of each month's cost by the price set now. */
  async report(emailsSent: boolean): Promise<EmailCount> {
    const settings = await this.switches.settings()
    const now = this.clock.now()
    const months = monthsBefore(monthOf(now), EMAIL_COUNT_MONTHS)
    const oldest = months.at(-1) ?? monthOf(now)
    const rows = await this.store.since(firstDayOf(oldest))
    const built: EmailCountMonth[] = []
    for (const month of months) {
      const ofMonth = rows.filter(({ day }) => day.startsWith(month))
      for (const provider of [...new Set(ofMonth.map((row) => row.provider))].sort()) {
        built.push(monthOfProvider(month, provider, ofMonth, settings.pricePer1000E4))
      }
    }
    return {
      provider: this.provider,
      emailsSent,
      codesCounted: settings.codesBySes,
      pricePer1000: settings.pricePer1000E4 / PRICE_SCALE,
      warnAt: settings.warnAt,
      months: built
    }
  }

  /** The emails given to the provider of now in the month of `at`. */
  monthTotal(at: Date = this.clock.now()): Promise<number> {
    const month = monthOf(at)
    return this.store.sentBetween(this.provider, firstDayOf(month), firstDayOf(nextMonth(month)))
  }

  private async bounce(kind: string, status: EmailStatus, at: Date, alsoSent: boolean): Promise<void> {
    const bounced = status === EMAIL_STATUS.Bounced
    const complained = status === EMAIL_STATUS.Complained
    if (!bounced && !complained && !alsoSent) return
    try {
      await this.store.add(dayOf(at), this.provider, kind, {
        ...(alsoSent && { sent: 1 }),
        ...(bounced && { bounced: 1 }),
        ...(complained && { complained: 1 })
      })
      if (alsoSent) await this.warn(at)
    } catch (error) {
      this.logger.error({ kind, error: describeError(error) }, 'what the provider said of an email was not counted')
    }
  }

  // Once in a month: the first look that finds the month's count at the number or above it tells the admins; the name of the alarm, which holds the provider and the month, keeps any later look from telling twice
  private async warn(at: Date): Promise<void> {
    const [{ warnAt, pricePer1000E4 }, total] = await Promise.all([this.switches.settings(), this.monthTotal(at)])
    if (total < warnAt) return
    const month = monthOf(at)
    const name = `emails-count-${this.provider}-${month}`
    await this.notifier.raise(name, {
      kind: NOTIFICATION_KIND.EmailsCountHigh,
      params: { count: total, limit: warnAt, provider: this.provider, month, estimate: costOf(total, pricePer1000E4) },
      key: name
    })
  }
}

/** The month and the months before it, the newest first. */
function monthsBefore(month: string, count: number): readonly string[] {
  const [year = 0, number = 1] = month.split('-').map(Number)
  return Array.from({ length: count }, (_unused, back) => {
    const index = year * 12 + (number - 1) - back
    return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`
  })
}

function monthOfProvider(
  month: string,
  provider: string,
  rows: readonly StoredEmailCount[],
  pricePer1000E4: number
): EmailCountMonth {
  const kinds = new Map<string, EmailCountKind>()
  for (const row of rows.filter((each) => each.provider === provider)) {
    const so = kinds.get(row.kind) ?? { kind: row.kind, sent: 0, bounced: 0, complained: 0 }
    kinds.set(row.kind, {
      kind: row.kind,
      sent: so.sent + row.sent,
      bounced: so.bounced + row.bounced,
      complained: so.complained + row.complained
    })
  }
  const list = [...kinds.values()].sort((a, b) => b.sent - a.sent || a.kind.localeCompare(b.kind))
  const sent = list.reduce((sum, { sent: each }) => sum + each, 0)
  return {
    month,
    provider,
    sent,
    bounced: list.reduce((sum, { bounced }) => sum + bounced, 0),
    complained: list.reduce((sum, { complained }) => sum + complained, 0),
    estimate: costOf(sent, pricePer1000E4),
    kinds: list
  }
}
