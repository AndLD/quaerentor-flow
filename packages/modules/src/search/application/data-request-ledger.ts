import {
  DATA_REQUEST_DAYS_KEPT,
  DATA_REQUEST_PROBLEM_KIND,
  type DataRequestProblemKind,
  type DataRequestReason
} from '@quaerentor/contracts'
import { type Clock, type Logger, NOTIFICATION_KIND, type Notifier, outletDomainOf } from '@quaerentor/kernel'

const DAY_MS = 24 * 60 * 60 * 1000

/** The most notices of blocked data requests the admins get in a UTC day; the domains past it are counted and told in one notice (I-172). */
export const DATA_REQUEST_NOTICES_PER_DAY = 10

/** The notices of one UTC day: what was told, and what the cap held back. */
interface DayOfNotices {
  readonly day: string
  readonly told: Set<string>
  readonly held: Set<string>
}

const emptyDay = (day: string): DayOfNotices => ({ day, told: new Set(), held: new Set() })

/** One call of a user's data request to an outside domain: when, and what went wrong with it, if anything. */
export interface DataRequestCall {
  /** The domain called, lower case and without the final dot: never the address, whose query may hold a key. */
  readonly host: string
  readonly at: Date
  readonly problem?: {
    readonly kind: DataRequestProblemKind
    readonly reason: DataRequestReason
    /** The status the domain answered with. */
    readonly status?: number
  }
}

/** What the calls came to against the domains, by day (13.10): the store of the ledger. */
export interface DataRequestDays {
  add(call: DataRequestCall): Promise<void>
  /** Forgets the days before `day`. */
  deleteBefore(day: Date): Promise<void>
}

/** What `DataRequests` tells of each call it makes. */
export interface DataRequestRecorder {
  /** Counts a call made just now. */
  record(call: Omit<DataRequestCall, 'at'>): Promise<void>
}

/** The start of the UTC day of a moment. */
export const dayOf = (moment: Date): Date => new Date(Math.floor(moment.getTime() / DAY_MS) * DAY_MS)

/**
 * The ledger of the users' data requests (task 13.10): the calls to each outside domain by day, with the failures and the refusals, kept for
 * 30 days. The first call of a day also forgets the days past. A call that a guard stopped tells the admins, once a day for each registrable
 * domain (its subdomains count together) and reason, at most {@link DATA_REQUEST_NOTICES_PER_DAY} notices a day; the first call of the next day
 * tells how many more domains were held back. A ledger that cannot be written never fails the request it counts.
 */
export class DataRequestLedger implements DataRequestRecorder {
  private pruned = 0
  private notices = emptyDay('')

  constructor(
    private readonly days: DataRequestDays,
    private readonly notifier: Pick<Notifier, 'tellAdmins'>,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  async record(call: Omit<DataRequestCall, 'at'>): Promise<void> {
    const at = this.clock.now()
    try {
      await this.days.add({ ...call, at })
      await this.closeDay(at)
      if (call.problem?.kind === DATA_REQUEST_PROBLEM_KIND.Refused) await this.tell(call.host, call.problem.reason)
      const today = dayOf(at).getTime()
      if (today > this.pruned) {
        this.pruned = today
        await this.days.deleteBefore(new Date(today - (DATA_REQUEST_DAYS_KEPT - 1) * DAY_MS))
      }
    } catch (error) {
      this.log.warn(
        { error: error instanceof Error ? error.message : String(error) },
        'a data request could not be counted'
      )
    }
  }

  /** Tells the admins that a guard stopped a request to `host`'s domain; the same domain and reason is told once a day, and the day's cap holds the rest back. */
  private async tell(host: string, reason: DataRequestReason): Promise<void> {
    const kind = NOTIFICATION_KIND.DataRequestBlocked
    const name = outletDomainOf(host)
    const key = `${kind}:${name}:${reason}:${this.notices.day}`
    if (this.notices.told.has(key)) return
    if (this.notices.told.size >= DATA_REQUEST_NOTICES_PER_DAY) {
      this.notices.held.add(name)
      return
    }
    this.notices.told.add(key)
    await this.notifier.tellAdmins({ kind, params: { name, reason }, key })
  }

  /** When a new day starts, tells how many domains the cap held back the day before, and starts the new day's count. */
  private async closeDay(at: Date): Promise<void> {
    const day = at.toISOString().slice(0, 10)
    if (day === this.notices.day) return
    const { day: before, held } = this.notices
    this.notices = emptyDay(day)
    if (held.size === 0) return
    const kind = NOTIFICATION_KIND.DataRequestBlocked
    await this.notifier.tellAdmins({ kind, params: { more: held.size, day: before }, key: `${kind}:more:${before}` })
  }
}
