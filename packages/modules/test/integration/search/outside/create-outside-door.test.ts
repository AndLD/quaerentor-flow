import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import { createOutsideDoor } from '../../../../src/search/infrastructure/outside/create-outside-door.js'
import { createTestDatabase } from '../../support/test-database.js'

const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const SPEC = { method: 'GET', url: 'https://news.google.com/rss/search?q=a', headers: {}, feed: true } as const

describe('the door that a process builds', () => {
  let database: Database
  let drop: () => Promise<void>
  const asked: string[] = []
  const requests = {
    fetch: (spec: { url: string }) => {
      asked.push(spec.url)
      return Promise.resolve({ status: 200, contentType: 'text/xml', body: 'feed' })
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
  })

  it('holds Google News by the limit of the code with the turns of its own memory where it has no Redis', async () => {
    const door = createOutsideDoor({ requests, database, log: silent, redisUrl: undefined })

    const began = Date.now()
    await door.requestsOf('google-news', 10_000).fetch(SPEC)
    await door.requestsOf('google-news', 10_000).fetch(SPEC)

    expect(asked).toHaveLength(2)
    // The second request waited for the pause of 2 to 3 seconds drawn for the first
    expect(Date.now() - began).toBeGreaterThanOrEqual(1900)
  })

  it('keeps the turns on the queue’s Redis where it has one, and reads the limits of the store', async () => {
    const source = `limited-${randomUUID()}.example`
    await database.outsideSourceLimit.create({
      data: { source, pauseFromMs: 300, pauseToMs: 300, updatedAt: new Date() }
    })
    const door = createOutsideDoor({ requests, database, log: silent, redisUrl: process.env['TEST_REDIS_URL'] ?? '' })

    const began = Date.now()
    await door.requestsOf(source, 10_000).fetch(SPEC)
    await door.requestsOf(source, 10_000).fetch(SPEC)

    expect(Date.now() - began).toBeGreaterThanOrEqual(280)
    const watcher = new Redis(process.env['TEST_REDIS_URL'] ?? '')
    expect((await watcher.keys(`*outside*${encodeURIComponent(source)}*`)).length).toBeGreaterThan(0)
    watcher.disconnect()
  })
})
