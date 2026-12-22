import type { UsageSeries } from '@quaerentor/contracts'

/** A time with no sample for longer than this many points is a gap in the chart, not a line through it (task 13.17). */
export const GAP_POINTS = 3

export interface ChartPoint {
  /** Seconds. */
  readonly at: number
  readonly value: number
}

/** The points of a figure that follow each other, split where a point was not read or a time went by with no sample. */
export function runsOf(
  times: readonly number[],
  values: readonly (number | null)[],
  pointSeconds: number
): ChartPoint[][] {
  const runs: ChartPoint[][] = []
  let last: number | undefined
  times.forEach((at, index) => {
    const value = values[index] ?? null
    if (value === null) {
      last = undefined
      return
    }
    const current = runs.at(-1)
    if (current === undefined || last === undefined || at - last > GAP_POINTS * pointSeconds) runs.push([{ at, value }])
    else current.push({ at, value })
    last = at
  })
  return runs
}

/** The highest value of the chart's axis: the limit, or what is used where that is more or there is none. */
export function axisTop(values: readonly (number | null)[], limit: number | null): number {
  const most = Math.max(0, ...values.map((value) => value ?? 0))
  return Math.max(limit ?? most * 1.1, most, 1)
}

/** The latest value that was read, none where no sample was. */
export function latestOf(values: readonly (number | null)[]): number | null {
  return values.findLast((value) => value !== null) ?? null
}

/** The points of a series that a run of the chart draws, in the chart's own units: `width` across for the span, `height` high for the axis. */
export function coordinates(
  run: readonly ChartPoint[],
  series: Pick<UsageSeries, 'until' | 'span'>,
  spanSeconds: number,
  top: number,
  size: { readonly width: number; readonly height: number }
): { x: number; y: number }[] {
  const from = series.until - spanSeconds
  return run.map(({ at, value }) => ({
    x: Math.min(Math.max(((at - from) / spanSeconds) * size.width, 0), size.width),
    y: size.height - (Math.min(value, top) / top) * size.height
  }))
}
