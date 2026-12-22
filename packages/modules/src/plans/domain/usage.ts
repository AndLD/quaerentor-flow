import { type Limit, leftOf } from './limit.js'
import type { Limits } from './plan.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** The start of the rolling 24 hours that end at `at`: a run counts when it was made after it, not on the calendar's day. */
export const rollingWindowStart = (at: Date): Date => new Date(at.getTime() - DAY_MS)

/** What a user uses of their limits. */
export interface Usage {
  readonly limits: Limits
  readonly botsUsed: number
  /** The runs of the rolling 24 hours. */
  readonly runsUsed: number
  /** The runs the user may still start; never below zero, and unlimited where the limit is. */
  readonly runsLeft: Limit
}

export const usageOf = (limits: Limits, botsUsed: number, runsUsed: number): Usage => ({
  limits,
  botsUsed,
  runsUsed,
  runsLeft: leftOf(limits.runsPer24Hours, runsUsed)
})
