export {
  COUNT_HOUR_MS,
  COUNTS_KEPT_DAYS,
  hourOf,
  NO_COUNTS,
  OUTSIDE_COUNTER,
  type OutsideCounter,
  type OutsideCounts,
  type OutsideCountsOf
} from '@quaerentor/kernel'

/** The token of the counts of the door among the providers. */
export const OUTSIDE_COUNTS = Symbol('OutsideCounts')
