const HOUR_MS = 60 * 60 * 1000

/** The span of publication times that a run looks at: from `from` (inclusive) to `to` (exclusive). */
export interface TimeWindow {
  readonly from: Date
  readonly to: Date
}

/**
 * The time window of a run that starts at `startedAt` (the rule of 0.1.0): from the end of the last finished run's window up to the start,
 * never longer than the look-back limit. The first run, and a run after a gap longer than the limit, look back over the whole limit. A
 * failed run is never the last finished one, so the span it missed stays in the next window. A last window that ends after the start (the
 * clock went back) gives an empty window, so no item is taken twice.
 */
export function nextTimeWindow(lastEnd: Date | null, startedAt: Date, lookBackHours: number): TimeWindow {
  const end = startedAt.getTime()
  const earliest = end - lookBackHours * HOUR_MS
  const from = Math.min(Math.max(lastEnd?.getTime() ?? earliest, earliest), end)
  return { from: new Date(from), to: startedAt }
}
