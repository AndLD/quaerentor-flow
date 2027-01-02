import { INCIDENT_SOURCE, type IncidentSource } from '@quaerentor/kernel'

// The watch of what a bot's scheduled runs find (task 18.3, the specification's page on support): runs that find nothing three times in a row,
// and a run whose items fall below 30% of the 7-day average of the runs before it.

export const FOUND_WATCH = {
  /** The scheduled runs in a row that found nothing. */
  emptyInARow: 3,
  /** The share of the average below which the items of a run fell. */
  dropShare: 0.3,
  /** The days of the average. */
  averageDays: 7,
  /** The fewest earlier runs in the days that make an average. */
  fewestEarlier: 3
} as const

/** What the watch tells of, as the source of its incident and the words of its fingerprint. */
export interface FoundAlarm {
  readonly source: Extract<IncidentSource, 'empty_runs' | 'items_drop'>
  readonly kind: string
}

export const EMPTY_RUNS: FoundAlarm = { source: INCIDENT_SOURCE.EmptyRuns, kind: 'nothing_found' }
export const ITEMS_DROP: FoundAlarm = { source: INCIDENT_SOURCE.ItemsDrop, kind: 'items_below_average' }

/**
 * What the items that a bot's scheduled runs of the days found tell, the newest run first: runs in a row that found nothing, or the newest
 * below the share of the average of those before it, or nothing.
 */
export function foundAlarmOf(newestFirst: readonly number[]): FoundAlarm | null {
  const [latest, ...earlier] = newestFirst
  if (latest === undefined) return null
  const row = newestFirst.slice(0, FOUND_WATCH.emptyInARow)
  if (row.length === FOUND_WATCH.emptyInARow && row.every((found) => found === 0)) return EMPTY_RUNS
  if (earlier.length < FOUND_WATCH.fewestEarlier) return null
  const average = earlier.reduce((sum, found) => sum + found, 0) / earlier.length
  return average > 0 && latest < FOUND_WATCH.dropShare * average ? ITEMS_DROP : null
}
