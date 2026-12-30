import { randomUUID } from 'node:crypto'
import { COUNT_HOUR_MS, NO_COUNTS, OUTSIDE_COUNTER, type OutsideCounts } from '@quaerentor/kernel'
import { CountingObserver } from '../../../../src/search/application/counting-observer.js'
import { InMemoryOutsideCounts, RedisOutsideCounts } from '../../../../src/queue/index.js'

const T0 = Math.floor(1_800_000_000_000 / COUNT_HOUR_MS) * COUNT_HOUR_MS

/** What the page of the admins reads (28.5): the same contract on the process's memory and on the queue's Redis, two connections as two processes. */
const adapters: {
  name: string
  make(clock: () => number): { writer: OutsideCounts; reader: OutsideCounts; close(): void }
}[] = [
  {
    name: 'InMemoryOutsideCounts',
    make: (clock) => {
      const one = new InMemoryOutsideCounts(clock)
      return { writer: one, reader: one, close: () => undefined }
    }
  },
  {
    name: 'RedisOutsideCounts, two connections',
    make: (clock) => {
      const prefix = `test-${process.env['JEST_WORKER_ID'] ?? '1'}-${randomUUID()}`
      const url = process.env['TEST_REDIS_URL'] ?? ''
      const writer = new RedisOutsideCounts(url, prefix, clock)
      const reader = new RedisOutsideCounts(url, prefix, clock)
      return {
        writer,
        reader,
        close: () => {
          writer.close()
          reader.close()
        }
      }
    }
  }
]

describe.each(adapters)('the counts of the outside sources: $name', (adapter) => {
  let now: number
  let counts: ReturnType<(typeof adapter)['make']>

  beforeEach(() => {
    now = T0 + 5 * 60 * 1000
    counts = adapter.make(() => now)
  })

  afterEach(() => {
    counts.close()
  })

  /** The writes of Redis are sent and not waited for: a read comes after they have been. */
  const settled = async (since: number, counter: keyof typeof NO_COUNTS, total: number): Promise<void> => {
    for (let wait = 0; wait < 50; wait += 1) {
      const sum = [...(await counts.reader.since(since)).values()].reduce((all, of) => all + of[counter], 0)
      if (sum === total) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  it('counts each source apart, by every counter, and shares them between processes', async () => {
    counts.writer.add('google-news', OUTSIDE_COUNTER.Requests, 5)
    counts.writer.add('google-news', OUTSIDE_COUNTER.Refused, 2)
    counts.writer.add('google-news', OUTSIDE_COUNTER.TriedAgain)
    counts.writer.add('feeds.example', OUTSIDE_COUNTER.Empty)
    counts.writer.add('google-news', OUTSIDE_COUNTER.LeftOut, 3)
    await settled(T0, 'leftOut', 3)
    await settled(T0, 'empty', 1)

    const found = await counts.reader.since(T0)

    expect(found.get('google-news')).toEqual({ ...NO_COUNTS, requests: 5, refused: 2, triedAgain: 1, leftOut: 3 })
    expect(found.get('feeds.example')).toEqual({ ...NO_COUNTS, empty: 1 })
  })

  it('adds the hours since a time and leaves the earlier ones out', async () => {
    now = T0 + 10_000
    counts.writer.add('google-news', OUTSIDE_COUNTER.Requests, 4)
    now = T0 + COUNT_HOUR_MS + 10_000
    counts.writer.add('google-news', OUTSIDE_COUNTER.Requests, 6)
    now = T0 + 3 * COUNT_HOUR_MS
    await settled(T0, 'requests', 10)

    expect((await counts.reader.since(T0)).get('google-news')?.requests).toBe(10)
    expect((await counts.reader.since(T0 + COUNT_HOUR_MS)).get('google-news')?.requests).toBe(6)
    expect((await counts.reader.since(T0 + 2 * COUNT_HOUR_MS)).size).toBe(0)
  })

  it('counts the events of the door by what came of each request', async () => {
    const observer = new CountingObserver(counts.writer)

    observer.observe({
      source: 'google-news',
      address: 'main',
      outcome: 'answered',
      waitedMs: 0,
      tries: 3,
      refusals: 2
    })
    observer.observe({ source: 'google-news', address: 'main', outcome: 'answered', waitedMs: 0, empty: true })
    observer.observe({
      source: 'google-news',
      address: 'main',
      outcome: 'failed',
      status: 429,
      waitedMs: 0,
      tries: 3,
      refusals: 3
    })
    observer.observe({ source: 'google-news', address: '', outcome: 'no-turn', waitedMs: 1000 })
    observer.leftOut('google-news')
    await settled(T0, 'leftOut', 1)
    await settled(T0, 'requests', 4)

    expect((await counts.reader.since(T0)).get('google-news')).toEqual({
      requests: 4,
      refused: 5,
      triedAgain: 4,
      failed: 1,
      empty: 1,
      leftOut: 1,
      noTurn: 1
    })
  })

  it('never fails a count: a connection that is away loses it', async () => {
    const away = new RedisOutsideCounts('redis://127.0.0.1:1', 'test-away', () => now)

    expect(() => {
      away.add('google-news', OUTSIDE_COUNTER.Requests)
    }).not.toThrow()
    // The count that could not be sent is lost, and nothing is left unhandled when the connection gives up
    await new Promise((resolve) => setTimeout(resolve, 300))
    away.close()
  })
})
