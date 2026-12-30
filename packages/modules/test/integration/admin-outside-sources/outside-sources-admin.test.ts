import { jest } from '@jest/globals'
import { randomUUID } from 'node:crypto'
import { OutsideSourcesAdmin } from '../../../src/admin-outside-sources/application/outside-sources-admin.js'
import { createDatabase, type Database, migrateDatabase } from '../../../src/database/index.js'
import { RedisFetcherStates, RedisOutsideCounts, RedisTurns } from '../../../src/queue/index.js'
import { CountingObserver } from '../../../src/search/application/counting-observer.js'
import { OutsideDoor } from '../../../src/search/application/outside-door.js'
import { LIMITS_KEPT_MS, SourceLimits } from '../../../src/search/application/outside-limits.js'
import type { OutsideTransport } from '../../../src/search/application/outside-transport.js'
import { NO_LIMIT } from '../../../src/search/domain/outside-limit.js'
import { PrismaFetchingServers } from '../../../src/search/infrastructure/outside/prisma-fetching-servers.js'
import { PrismaSourceLimits } from '../../../src/search/infrastructure/outside/prisma-source-limits.js'
import { createTestDatabase } from '../support/test-database.js'

const redisUrl = process.env['TEST_REDIS_URL'] ?? ''
const SPEC = { method: 'GET', url: 'https://wait.example/rss', headers: {}, feed: true } as const
const SOURCE = 'wait.example'

describe('the outside sources of the admin area, against a real store and a real Redis', () => {
  const log = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  let database: Database
  let drop: () => Promise<void>
  let prefix: string
  const closers: (() => unknown)[] = []
  let clock: number

  beforeAll(async () => {
    const test = await createTestDatabase('admin_outside_sources')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    prefix = `test-${process.env['JEST_WORKER_ID'] ?? '1'}-admin-${randomUUID()}`
    clock = Date.now()
  })

  afterEach(async () => {
    await database.outsideSourceLimit.deleteMany()
    await database.outsideFetcher.deleteMany()
    for (const close of closers.splice(0)) await close()
  })

  /** The admin area's side: its own connections to the same Redis. */
  const adminArea = (): OutsideSourcesAdmin => {
    const counts = new RedisOutsideCounts(redisUrl, prefix)
    const turns = new RedisTurns(redisUrl, prefix)
    const states = new RedisFetcherStates(redisUrl, prefix)
    closers.push(
      () => {
        counts.close()
      },
      () => turns.close(),
      () => {
        states.close()
      }
    )
    return new OutsideSourcesAdmin(
      new PrismaSourceLimits(database),
      new PrismaFetchingServers(database),
      counts,
      turns,
      states,
      {
        now: () => new Date()
      }
    )
  }

  /** A runner: a door of its own, which reads the limits as it does, with the time of the test for the table's cache. */
  const runner = (): { door: OutsideDoor; fetched: () => number } => {
    const turns = new RedisTurns(redisUrl, prefix)
    const counts = new RedisOutsideCounts(redisUrl, prefix)
    closers.push(
      () => turns.close(),
      () => {
        counts.close()
      }
    )
    let fetched = 0
    const transport: OutsideTransport = {
      address: 'main',
      fetch: () => {
        fetched += 1
        return Promise.resolve({
          status: 200,
          contentType: 'text/xml',
          body: '<rss><channel><item><title>a</title></item></channel></rss>'
        })
      }
    }
    return {
      door: new OutsideDoor({
        limits: new SourceLimits(new PrismaSourceLimits(database), log, () => clock),
        turns,
        choice: { candidatesOf: () => [transport] },
        observer: new CountingObserver(counts)
      }),
      fetched: () => fetched
    }
  }

  const send = (door: OutsideDoor): Promise<unknown> =>
    door.send({ source: SOURCE, maxWaitMs: 30_000, spec: SPEC }).catch((error: unknown) => error)

  it('changes the limit of a source while requests wait: they go from the next read, with no restart, and the queue is seen on the way', async () => {
    const admin = adminArea()
    await admin.set(SOURCE, { ...NO_LIMIT, perMinute: 1 })
    const { door, fetched } = runner()

    await send(door)
    const waiting = send(door)
    await new Promise((resolve) => setTimeout(resolve, 600))
    const seen = (await admin.list()).hosts.find(({ id }) => id === SOURCE)

    expect(fetched()).toBe(1)
    expect(seen).toMatchObject({ waiting: 1, limit: { perMinute: 1 }, day: { requests: 1 } })
    expect(seen?.longestWaitMs).toBeGreaterThan(300)

    // The admin switches the limit off; the runner reads the table again after its few seconds
    await admin.set(SOURCE, { ...NO_LIMIT })
    clock += LIMITS_KEPT_MS + 1
    await waiting

    expect(fetched()).toBe(2)
    const after = (await admin.list()).hosts.find(({ id }) => id === SOURCE)
    expect(after).toMatchObject({ waiting: 0, unlimited: true, day: { requests: 2 } })
  }, 20_000)

  it('ends a pause that a refusal set, for the requests that wait for it', async () => {
    const admin = adminArea()
    const { door, fetched } = runner()
    const turns = new RedisTurns(redisUrl, prefix)
    closers.push(() => turns.close())
    await turns.pause({ source: SOURCE, key: '' }, 'main', Date.now() + 600_000)

    const waiting = send(door)
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(fetched()).toBe(0)
    expect((await admin.list()).hosts.find(({ id }) => id === SOURCE)).toMatchObject({ waiting: 1 })
    expect((await admin.list()).hosts.find(({ id }) => id === SOURCE)?.pausedUntil).not.toBeNull()

    expect((await admin.endPause(SOURCE))?.pausedUntil).toBeNull()
    await waiting

    expect(fetched()).toBe(1)
  }, 20_000)

  it('keeps the setting in the store, puts the default back by removing it, and shows the servers of the list with the state the runners saw', async () => {
    const admin = adminArea()
    await database.outsideFetcher.create({
      data: {
        name: 'alpha',
        address: 'http://alpha:3003',
        publicAddress: '203.0.113.7',
        sealedSecret: 's',
        createdAt: new Date(),
        checkedAt: new Date()
      }
    })
    const states = new RedisFetcherStates(redisUrl, prefix)
    closers.push(() => {
      states.close()
    })
    states.record('alpha', false)
    await new Promise((resolve) => setTimeout(resolve, 100))

    await admin.set('google-news', { ...NO_LIMIT, pause: { fromMs: 100, toMs: 200 }, tries: 4 })
    const list = await admin.list()

    expect(await database.outsideSourceLimit.findUnique({ where: { source: 'google-news' } })).toMatchObject({
      pauseFromMs: 100,
      pauseToMs: 200,
      tries: 4
    })
    expect(list.sources[0]).toMatchObject({ changed: true, limit: { tries: 4 } })
    expect(list.fetchers.map(({ name, answers }) => [name, answers])).toEqual([
      ['main', true],
      ['alpha', false]
    ])
    expect(list.fetchers[1]?.reads).toBeNull()

    expect((await admin.reset('google-news'))?.changed).toBe(false)
    expect(await database.outsideSourceLimit.count()).toBe(0)
  })
})
