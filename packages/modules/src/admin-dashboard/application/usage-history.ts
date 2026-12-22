import {
  USAGE_POINT_SECONDS,
  USAGE_RESOURCE,
  USAGE_RESOURCES,
  USAGE_SPAN,
  USAGE_SPAN_SECONDS,
  type UsageResource,
  type UsageSeries,
  type UsageSpan
} from '@quaerentor/contracts'
import {
  type Clock,
  type JobQueue,
  type ResourceSample,
  type ResourceSamples,
  SAMPLE_RESOLUTION
} from '@quaerentor/kernel'
import { DATABASE_STORAGE_LIMIT_BYTES } from './dashboard.js'
import type { Machine } from './machine.js'

export const USAGE_HISTORY = Symbol('UsageHistory')

/** The samples as points of a span: each point holds the highest of each figure among the samples that fall in its stretch of time. */
export function pointsOf(
  samples: readonly ResourceSample[],
  pointSeconds: number
): { times: number[]; columns: (number | null)[][] } {
  const stretch = pointSeconds * 1000
  const points = new Map<number, (number | null)[]>()
  for (const { at, values } of samples) {
    const start = Math.floor(at.getTime() / stretch) * stretch
    const held = points.get(start) ?? USAGE_RESOURCES.map(() => null)
    points.set(
      start,
      held.map((value, index) => {
        const next = values[index] ?? null
        return value === null || next === null ? (value ?? next) : Math.max(value, next)
      })
    )
  }
  const starts = [...points.keys()].sort((a, b) => a - b)
  return {
    times: starts.map((start) => start / 1000),
    columns: USAGE_RESOURCES.map((_, index) => starts.map((start) => points.get(start)?.[index] ?? null))
  }
}

/**
 * The use of the resources over a span (task 13.17), from the samples kept in the queue's server. It asks the database for nothing, and a
 * server that does not answer gives a span with no points: a gap in the charts, not a failure of the page.
 */
export class UsageHistory {
  constructor(
    private readonly samples: Pick<ResourceSamples, 'read'>,
    private readonly queue: Pick<JobQueue, 'memory'>,
    private readonly machine: Machine,
    private readonly clock: Clock
  ) {}

  async read(span: UsageSpan): Promise<UsageSeries> {
    const now = this.clock.now()
    const since = new Date(now.getTime() - USAGE_SPAN_SECONDS[span] * 1000)
    const pointSeconds = USAGE_POINT_SECONDS[span]
    const resolution = span === USAGE_SPAN.Hour ? SAMPLE_RESOLUTION.Raw : SAMPLE_RESOLUTION.Minute
    const [taken, limits] = await Promise.all([this.samples.read(since, resolution).catch(() => []), this.limits()])
    const { times, columns } = pointsOf(taken, pointSeconds)
    return {
      span,
      pointSeconds,
      until: Math.floor(now.getTime() / 1000),
      times,
      figures: USAGE_RESOURCES.map((resource, index) => ({
        resource,
        limit: limits[resource],
        values: columns[index] ?? []
      }))
    }
  }

  /** What each figure is limited by now. */
  private async limits(): Promise<Record<UsageResource, number | null>> {
    const [queue, memory, disk] = await Promise.all([
      this.queue.memory().then(
        ({ limit }) => limit,
        () => null
      ),
      this.machine.memory(),
      this.machine.disk()
    ])
    return {
      [USAGE_RESOURCE.DatabaseStorage]: DATABASE_STORAGE_LIMIT_BYTES,
      [USAGE_RESOURCE.QueueMemory]: queue,
      [USAGE_RESOURCE.Memory]: memory.limit,
      [USAGE_RESOURCE.Disk]: disk.limit
    }
  }
}
