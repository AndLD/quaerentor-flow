import { randomUUID } from 'node:crypto'
import { DataRequestFailed } from '../../../../src/search/application/guarded-fetcher.js'
import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import { createOutsideDoor } from '../../../../src/search/infrastructure/outside/create-outside-door.js'
import { createTestDatabase } from '../../support/test-database.js'

const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const FEED = '<rss><channel><item><title>a</title></item></channel></rss>'
const SPEC = { method: 'GET', url: 'https://news.google.com/rss/search?q=a', headers: {}, feed: true } as const

describe('the door that a process builds', () => {
  let database: Database
  let drop: () => Promise<void>
  const asked: string[] = []
  /** The failures that the next requests meet, in order, before any answer. */
  const refusals: Error[] = []
  const times: number[] = []
  const requests = {
    fetch: (spec: { url: string }) => {
      asked.push(spec.url)
      const refusal = refusals.shift()
      if (refusal !== undefined) return Promise.reject(refusal)
      times.push(Date.now())
      return Promise.resolve({ status: 200, contentType: 'text/xml', body: FEED })
    }
  }

  beforeAll(async () => {
    const test = await createTestDatabase('create_outside_door')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    asked.length = 0
    refusals.length = 0
    times.length = 0
  })

  it('holds Google News by the limit of the code with the turns of its own memory where it has no Redis', async () => {
    const { door } = createOutsideDoor({ requests, database, log: silent, redisUrl: undefined })

    const began = Date.now()
    await door.requestsOf('google-news', 10_000).fetch(SPEC)
    await door.requestsOf('google-news', 10_000).fetch(SPEC)

    expect(asked).toHaveLength(2)
    // The second request waited for the pause of 2 to 3 seconds drawn for the first
    expect(Date.now() - began).toBeGreaterThanOrEqual(1900)
  })

  it('closes the connections that it opened to Redis, and has none to close where it has no Redis', async () => {
    const without = createOutsideDoor({ requests, database, log: silent, redisUrl: undefined })
    await expect(without.close()).resolves.toBeUndefined()

    // A closed port: the connections are made at the first command, so closing them with none made is as harmless
    const shared = createOutsideDoor({ requests, database, log: silent, redisUrl: 'redis://127.0.0.1:1' })
    await expect(shared.close()).resolves.toBeUndefined()
  })

  it('keeps the turns on the queue’s Redis where it has one, shared with the other processes, and reads the limits of the store', async () => {
    const source = `limited-${randomUUID()}.example`
    await database.outsideSourceLimit.create({
      data: { source, pauseFromMs: 300, pauseToMs: 300, updatedAt: new Date() }
    })
    const redisUrl = process.env['TEST_REDIS_URL'] ?? ''
    const { door: one } = createOutsideDoor({ requests, database, log: silent, redisUrl })
    const { door: other } = createOutsideDoor({ requests, database, log: silent, redisUrl })

    // Two doors, as of two processes: the pause that one request sets holds the other's
    const began = Date.now()
    await one.requestsOf(source, 10_000).fetch(SPEC)
    await other.requestsOf(source, 10_000).fetch(SPEC)

    expect(Date.now() - began).toBeGreaterThanOrEqual(280)
  })

  it('shares a site’s refusal between processes: the one that met it waits, and so does another that never read the source, though it has no limit (28.2)', async () => {
    const source = `refused-${randomUUID()}.example`
    const spec = { ...SPEC, url: `https://${source}/rss` }
    const redisUrl = process.env['TEST_REDIS_URL'] ?? ''
    const { door: one } = createOutsideDoor({ requests, database, log: silent, redisUrl })
    const { door: other } = createOutsideDoor({ requests, database, log: silent, redisUrl })
    refusals.push(new DataRequestFailed(`${source} answered 429`, 429, 1500))

    const began = Date.now()
    const first = one.requestsOf(source, 10_000).fetch(spec)
    // The refusal is met at once; the other process asks while the source is paused
    await new Promise((resolve) => setTimeout(resolve, 300))
    const second = other.requestsOf(source, 10_000).fetch(spec)
    await Promise.all([first, second])

    expect(times).toHaveLength(2)
    // Neither went out before the pause of 1.5 seconds that the site named, whichever process asked
    expect(Math.min(...times) - began).toBeGreaterThanOrEqual(1400)
  })
})
