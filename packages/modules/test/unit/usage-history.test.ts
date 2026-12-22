import { jest } from '@jest/globals'
import { NotFoundException } from '@nestjs/common'
import { USAGE_RESOURCES } from '@quaerentor/contracts'
import {
  MINUTE_SAMPLES_KEPT_MS,
  type ResourceSample,
  type ResourceSamples,
  RAW_SAMPLES_KEPT_MS
} from '@quaerentor/kernel'
import { DATABASE_STORAGE_LIMIT_BYTES, type Dashboard } from '../../src/admin-dashboard/application/dashboard.js'
import type { Machine } from '../../src/admin-dashboard/application/machine.js'
import { DATABASE_READING_MS, ResourceSampler } from '../../src/admin-dashboard/application/resource-sampler.js'
import { pointsOf, UsageHistory } from '../../src/admin-dashboard/application/usage-history.js'
import { DashboardController } from '../../src/admin-dashboard/interfaces/dashboard.controller.js'
import { InMemoryJobQueue, InMemoryResourceSamples } from '../../src/queue/index.js'

const start = new Date('2026-12-21T12:00:00Z')
const machine: Machine = {
  memory: () => Promise.resolve({ used: 400, limit: 1000 }),
  disk: () => Promise.resolve({ used: 5000, limit: 20_000 })
}
const sample = (seconds: number, values: (number | null)[]): ResourceSample => ({
  at: new Date(start.getTime() + seconds * 1000),
  values
})
const log = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }

describe('the samples as points of a span', () => {
  it('holds the highest of each figure among the samples of a point, and a gap where none was taken', () => {
    const { times, columns } = pointsOf(
      [sample(0, [1, null, 3, 4]), sample(10, [2, null, 1, null]), sample(300, [5, 6, 7, 8])],
      120
    )

    expect(times).toEqual([start.getTime() / 1000, start.getTime() / 1000 + 240])
    expect(columns).toEqual([
      [2, 5],
      [null, 6],
      [3, 7],
      [4, 8]
    ])
  })
})

describe('the use of resources over a span', () => {
  const now = new Date(start.getTime() + 2 * 24 * 3600 * 1000)

  async function setUp(): Promise<{ samples: InMemoryResourceSamples; history: UsageHistory }> {
    const samples = new InMemoryResourceSamples()
    await samples.record(sample(0, [100, 10, 400, 5000]))
    await samples.record({ at: new Date(now.getTime() - 20_000), values: [100, 11, 410, 5000] })
    await samples.record({ at: new Date(now.getTime() - 10_000), values: [100, 12, 420, 5000] })
    return { samples, history: new UsageHistory(samples, new InMemoryJobQueue(), machine, { now: () => now }) }
  }

  it('reads the last hour as sampled, with each figure against its limit now', async () => {
    const { history } = await setUp()

    const series = await history.read('hour')

    expect(series).toMatchObject({ span: 'hour', pointSeconds: 10, until: now.getTime() / 1000 })
    expect(series.times).toHaveLength(2)
    expect(series.figures.map(({ resource }) => resource)).toEqual([...USAGE_RESOURCES])
    expect(series.figures.map(({ limit }) => limit)).toEqual([DATABASE_STORAGE_LIMIT_BYTES, null, 1000, 20_000])
    expect(series.figures[1]?.values).toEqual([11, 12])
  })

  it('reads a day, 7 days and 30 days from the minutes, a time with no sample having no point', async () => {
    const { history } = await setUp()

    expect((await history.read('day')).times).toHaveLength(1)
    expect((await history.read('week')).times).toHaveLength(2)
    const month = await history.read('month')
    expect(month.times).toHaveLength(2)
    expect(month.figures[2]?.values).toEqual([400, 420])
  })

  it('gives a span with no points where the queue’s server does not answer, and no limit of its memory', async () => {
    const samples: ResourceSamples = {
      record: () => Promise.resolve(),
      read: () => Promise.reject(new Error('down')),
      close: () => Promise.resolve()
    }
    const queue = new InMemoryJobQueue()
    jest.spyOn(queue, 'memory').mockRejectedValue(new Error('down'))

    const series = await new UsageHistory(samples, queue, machine, { now: () => now }).read('day')

    expect(series.times).toEqual([])
    expect(series.figures.map(({ values, limit }) => [values, limit])).toEqual([
      [[], DATABASE_STORAGE_LIMIT_BYTES],
      [[], null],
      [[], 1000],
      [[], 20_000]
    ])
  })
})

describe('what the in-memory samples keep', () => {
  it('lets the samples go after an hour, and the minutes after 30 days', async () => {
    const samples = new InMemoryResourceSamples()
    await samples.record(sample(0, [1, 1, 1, 1]))
    const later = new Date(start.getTime() + RAW_SAMPLES_KEPT_MS + 1000)
    await samples.record({ at: later, values: [2, 2, 2, 2] })
    expect((await samples.read(start, 'raw')).map(({ values }) => values[0])).toEqual([2])
    expect((await samples.read(start, 'minute')).map(({ values }) => values[0])).toEqual([1, 2])

    await samples.record({ at: new Date(start.getTime() + MINUTE_SAMPLES_KEPT_MS + 120_000), values: [3, 3, 3, 3] })
    expect((await samples.read(start, 'minute')).map(({ values }) => values[0])).toEqual([2, 3])
  })

  it('closes with nothing to let go', async () => {
    await expect(new InMemoryResourceSamples().close()).resolves.toBeUndefined()
  })

  it('folds the samples of a minute into their highest, a figure not read yielding to one that was', async () => {
    const samples = new InMemoryResourceSamples()
    await samples.record(sample(0, [5, null, 1, null]))
    await samples.record(sample(10, [3, 2, 9, null]))
    await samples.record(sample(20, [null, 1, 2, null]))

    expect(await samples.read(start, 'minute')).toEqual([{ at: start, values: [5, 2, 9, null] }])
  })
})

describe('the sampler', () => {
  function setUp(): {
    taken: ResourceSample[]
    clock: { at: Date; now: () => Date }
    sampler: ResourceSampler
    databaseReads: () => number
    queue: InMemoryJobQueue
  } {
    const taken: ResourceSample[] = []
    const clock = { at: start, now: (): Date => clock.at }
    const queue = new InMemoryJobQueue()
    let reads = 0
    const store = {
      databaseBytes: (): Promise<number> => {
        reads += 1
        return Promise.resolve(1000 * reads)
      }
    }
    const samples = {
      record: (sampled: ResourceSample): Promise<void> => {
        taken.push(sampled)
        return Promise.resolve()
      }
    }
    return {
      taken,
      clock,
      queue,
      databaseReads: () => reads,
      sampler: new ResourceSampler(samples, store, queue, machine, clock, log)
    }
  }

  it('takes the queue’s memory and the server’s, and the database’s size once an hour with the last held between', async () => {
    const { sampler, taken, clock, databaseReads } = setUp()

    await sampler.take()
    for (const seconds of [10, 20, 3590]) {
      clock.at = new Date(start.getTime() + seconds * 1000)
      await sampler.take()
    }
    expect(databaseReads()).toBe(1)
    expect(taken.map(({ values }) => values[0])).toEqual([1000, 1000, 1000, 1000])
    expect(taken[0]?.values).toEqual([1000, 0, 400, 5000])

    clock.at = new Date(start.getTime() + DATABASE_READING_MS)
    await sampler.take()
    expect(databaseReads()).toBe(2)
    expect(taken.at(-1)?.values[0]).toBe(2000)
  })

  it('leaves out a figure that cannot be read and loses a sample that cannot be kept, without failing', async () => {
    const { sampler, queue, taken } = setUp()
    jest.spyOn(queue, 'memory').mockRejectedValue(new Error('down'))
    await sampler.take()
    expect(taken[0]?.values[1]).toBeNull()

    const failing = new ResourceSampler(
      { record: () => Promise.reject(new Error('down')) },
      { databaseBytes: () => Promise.reject(new Error('asleep')) },
      queue,
      machine,
      { now: () => start },
      log
    )
    await expect(failing.take()).resolves.toBeUndefined()
    const asleep = {
      memory: () => Promise.reject(new Error('no memory')),
      disk: () => Promise.reject(new Error('no disk'))
    }
    const unread: ResourceSample[] = []
    await new ResourceSampler(
      { record: (sampled) => Promise.resolve(void unread.push(sampled)) },
      { databaseBytes: () => Promise.resolve(7) },
      queue,
      asleep,
      { now: () => start },
      log
    ).take()
    expect(unread[0]?.values).toEqual([7, null, null, null])
    expect(log.warn).toHaveBeenCalledWith(expect.anything(), 'A sample of the use of resources was lost')
  })

  it('does not take a sample while one is being taken, and takes one at once and then every 10 seconds when it starts', async () => {
    jest.useFakeTimers()
    try {
      const { sampler, taken } = setUp()
      await Promise.all([sampler.take(), sampler.take()])
      expect(taken).toHaveLength(1)

      sampler.start()
      sampler.start()
      await jest.advanceTimersByTimeAsync(25_000)
      sampler.onModuleDestroy()
      await jest.advanceTimersByTimeAsync(30_000)
      expect(taken).toHaveLength(4)
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('the route of the use of resources', () => {
  it('answers a span, and 404 for another', async () => {
    const history = new UsageHistory(new InMemoryResourceSamples(), new InMemoryJobQueue(), machine, {
      now: () => start
    })
    const controller = new DashboardController({} as unknown as Dashboard, history)

    await expect(controller.usage('week')).resolves.toMatchObject({ span: 'week' })
    expect(() => controller.usage('year')).toThrow(NotFoundException)
  })
})
