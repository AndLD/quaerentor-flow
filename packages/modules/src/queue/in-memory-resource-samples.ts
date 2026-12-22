import {
  MINUTE_SAMPLES_KEPT_MS,
  minuteOf,
  RAW_SAMPLES_KEPT_MS,
  type ResourceSample,
  type ResourceSamples,
  SAMPLE_RESOLUTION,
  type SampleResolution
} from '@quaerentor/kernel'

/** The highest of each figure of two readings; a figure that one lacks is the other's. */
function highest(a: readonly (number | null)[], b: readonly (number | null)[]): (number | null)[] {
  return a.map((value, index) => {
    const other = b[index] ?? null
    return value === null || other === null ? (value ?? other) : Math.max(value, other)
  })
}

/** `ResourceSamples` in the process's memory, for the tests and for a process with no queue's server. */
export class InMemoryResourceSamples implements ResourceSamples {
  private raw: ResourceSample[] = []
  private readonly minutes = new Map<number, ResourceSample>()

  record(sample: ResourceSample): Promise<void> {
    const at = sample.at.getTime()
    this.raw = [...this.raw, sample].filter(({ at: kept }) => kept.getTime() >= at - RAW_SAMPLES_KEPT_MS)
    const minute = minuteOf(sample.at)
    const folded = this.minutes.get(minute.getTime())
    this.minutes.set(minute.getTime(), {
      at: minute,
      values: folded === undefined ? sample.values : highest(folded.values, sample.values)
    })
    for (const start of this.minutes.keys()) if (start < at - MINUTE_SAMPLES_KEPT_MS) this.minutes.delete(start)
    return Promise.resolve()
  }

  read(since: Date, resolution: SampleResolution): Promise<ResourceSample[]> {
    const kept = resolution === SAMPLE_RESOLUTION.Raw ? this.raw : [...this.minutes.values()]
    return Promise.resolve(kept.filter(({ at }) => at >= since).sort((a, b) => a.at.getTime() - b.at.getTime()))
  }

  close(): Promise<void> {
    return Promise.resolve()
  }
}
