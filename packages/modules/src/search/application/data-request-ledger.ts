import { DATA_REQUEST_DAYS_KEPT, type DataRequestProblemKind, type DataRequestReason } from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'

const DAY_MS = 24 * 60 * 60 * 1000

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
 * 30 days. The first call of a day also forgets the days past. A ledger that cannot be written never fails the request it counts.
 */
export class DataRequestLedger implements DataRequestRecorder {
  private pruned = 0

  constructor(
    private readonly days: DataRequestDays,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  async record(call: Omit<DataRequestCall, 'at'>): Promise<void> {
    const at = this.clock.now()
    try {
      await this.days.add({ ...call, at })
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
}
