import { jest } from '@jest/globals'
import { type StoredLimits, SourceLimits, LIMITS_KEPT_MS } from '../../../../src/search/application/outside-limits.js'
import { GOOGLE_NEWS_SOURCE, NO_LIMIT, type SourceLimit } from '../../../../src/search/domain/outside-limit.js'

const silent = { debug: () => undefined, info: () => undefined, warn: jest.fn(), error: () => undefined }

class Table implements StoredLimits {
  reads = 0
  rows = new Map<string, SourceLimit>()
  failing = false

  all(): Promise<ReadonlyMap<string, SourceLimit>> {
    this.reads += 1
    return this.failing ? Promise.reject(new Error('the store is away')) : Promise.resolve(new Map(this.rows))
  }
}

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('the limits of the sources', () => {
  let table: Table
  let now: number
  let limits: SourceLimits

  beforeEach(() => {
    table = new Table()
    now = 1_000_000
    limits = new SourceLimits(table, silent, () => now)
  })

  it('are the code’s while the table is empty: a pause of 2 to 3 seconds for Google News and none for any other', async () => {
    expect(await limits.limitOf(GOOGLE_NEWS_SOURCE)).toEqual({ ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } })
    expect(await limits.limitOf('example.com')).toEqual(NO_LIMIT)
  })

  it('are an admin’s row over the code’s, and a row with every part off switches a default limit off', async () => {
    table.rows.set('example.com', { ...NO_LIMIT, perMinute: 20 })
    table.rows.set(GOOGLE_NEWS_SOURCE, NO_LIMIT)

    expect(await limits.limitOf('example.com')).toEqual({ ...NO_LIMIT, perMinute: 20 })
    expect(await limits.limitOf(GOOGLE_NEWS_SOURCE)).toEqual(NO_LIMIT)
  })

  it('read the table once in a while and not for each request, whatever the sources', async () => {
    await Promise.all([limits.limitOf('a.example'), limits.limitOf('b.example'), limits.limitOf(GOOGLE_NEWS_SOURCE)])
    await limits.limitOf('c.example')
    now += LIMITS_KEPT_MS - 1
    await limits.limitOf('d.example')

    expect(table.reads).toBe(1)
  })

  it('see a change of the table after that while, with no restart, and never make a request wait for the read that brings it', async () => {
    await limits.limitOf('example.com')
    table.rows.set('example.com', { ...NO_LIMIT, atOnce: 1 })

    expect(await limits.limitOf('example.com')).toEqual(NO_LIMIT)
    now += LIMITS_KEPT_MS
    // The request that finds the read stale goes by what it has, and the table is read behind it
    expect(await limits.limitOf('example.com')).toEqual(NO_LIMIT)
    await flush()
    expect(await limits.limitOf('example.com')).toEqual({ ...NO_LIMIT, atOnce: 1 })
    expect(table.reads).toBe(2)
  })

  it('see a change at once after `forget`, also when a read that began before it comes back with the old rows', async () => {
    await limits.limitOf('example.com')
    table.rows.set('example.com', { ...NO_LIMIT, atOnce: 1 })
    limits.forget()
    expect(await limits.limitOf('example.com')).toEqual({ ...NO_LIMIT, atOnce: 1 })

    now += LIMITS_KEPT_MS
    const old = new Map(table.rows)
    table.rows.set('example.com', { ...NO_LIMIT, atOnce: 2 })
    const waiting = limits.limitOf('example.com')
    limits.forget()
    table.rows = old
    await waiting
    await flush()
    // The read that the first call began holds rows of before the forget: the next call reads again
    table.rows.set('example.com', { ...NO_LIMIT, atOnce: 3 })
    expect(await limits.limitOf('example.com')).toEqual({ ...NO_LIMIT, atOnce: 3 })
  })

  it('stand as they were when the table cannot be read, and are the code’s when it never could, and are read again after that while', async () => {
    table.failing = true
    expect(await limits.limitOf(GOOGLE_NEWS_SOURCE)).toEqual({ ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } })
    expect(silent.warn).toHaveBeenCalledTimes(1)

    table.failing = false
    table.rows.set('example.com', { ...NO_LIMIT, perHour: 5 })
    // The failed read counts as a read: the table is asked again after the while, and the first read that succeeds is waited for
    expect(await limits.limitOf('example.com')).toEqual(NO_LIMIT)
    now += LIMITS_KEPT_MS
    expect(await limits.limitOf('example.com')).toEqual({ ...NO_LIMIT, perHour: 5 })

    table.failing = true
    now += LIMITS_KEPT_MS
    expect(await limits.limitOf('example.com')).toEqual({ ...NO_LIMIT, perHour: 5 })
    await flush()
    expect(await limits.limitOf('example.com')).toEqual({ ...NO_LIMIT, perHour: 5 })
  })
})
