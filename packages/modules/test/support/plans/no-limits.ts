import type { Limits } from '../../../src/plans/index.js'

/** Limits no test of something else reaches: a plan as large as a test needs it. */
export const LARGE_LIMITS: Limits = {
  bots: 100,
  topicsPerBot: 100,
  runsPer24Hours: 5,
  fixedItemsPerBot: 100,
  retentionDays: 365
}

/** The limits of a user as the bots and the runs read them, the same for every user. */
export const largeLimits = (
  overrides: Partial<Limits> = {}
): { limitsOf: () => Promise<Limits>; runsPer24Hours: () => Promise<number> } => {
  const limits = { ...LARGE_LIMITS, ...overrides }
  return { limitsOf: () => Promise.resolve(limits), runsPer24Hours: () => Promise.resolve(limits.runsPer24Hours) }
}
