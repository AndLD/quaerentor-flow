import type { Limit } from '@quaerentor/contracts'
import type { LimitName, LimitOverride, Limits } from '../../../src/plans/index.js'

/** Numbers for every limit: what the tests give a user, and what the store holds in a column. */
export type NumberedLimits = Readonly<Record<LimitName, number>>

/** Limits no test of something else reaches: a plan as large as a test needs it. */
export const LARGE_LIMITS: NumberedLimits = {
  bots: 100,
  topicsPerBot: 100,
  runsPer24Hours: 5,
  fixedItemsPerBot: 100,
  retentionDays: 365,
  dataRequestTestsPerDay: 100,
  sentenceLength: 500,
  guestsPerBot: 10
}

/** The limits of a user as the bots and the runs read them, the same for every user. */
export const largeLimits = (
  overrides: LimitOverride = {}
): { limitsOf: () => Promise<Limits>; runsPer24Hours: () => Promise<Limit> } => {
  const limits: Limits = { ...LARGE_LIMITS, ...overrides }
  return { limitsOf: () => Promise.resolve(limits), runsPer24Hours: () => Promise.resolve(limits.runsPer24Hours) }
}
