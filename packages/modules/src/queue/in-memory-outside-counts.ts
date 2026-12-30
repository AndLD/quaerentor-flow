import {
  COUNT_HOUR_MS,
  hourOf,
  NO_COUNTS,
  type OutsideCounter,
  type OutsideCounts,
  type OutsideCountsOf
} from '@quaerentor/kernel'

/** The counts in the memory of one process: for the tests and for a process with no Redis. */
export class InMemoryOutsideCounts implements OutsideCounts {
  private readonly hours = new Map<string, number>()

  constructor(private readonly now: () => number = Date.now) {}

  add(source: string, counter: OutsideCounter, by = 1): void {
    const id = JSON.stringify([source, hourOf(this.now()), counter])
    this.hours.set(id, (this.hours.get(id) ?? 0) + by)
  }

  since(sinceMs: number): Promise<ReadonlyMap<string, OutsideCountsOf>> {
    const sources = new Map<string, Record<OutsideCounter, number>>()
    for (const [id, count] of this.hours) {
      const [source, hour, counter] = JSON.parse(id) as [string, number, OutsideCounter]
      if (hour + COUNT_HOUR_MS <= sinceMs) continue
      const of = sources.get(source) ?? { ...NO_COUNTS }
      of[counter] += count
      sources.set(source, of)
    }
    return Promise.resolve(sources)
  }
}
