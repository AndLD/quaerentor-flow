import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import { SourceLimits } from '../../../../src/search/application/outside-limits.js'
import { GOOGLE_NEWS_SOURCE, NO_LIMIT } from '../../../../src/search/domain/outside-limit.js'
import { PrismaSourceLimits } from '../../../../src/search/infrastructure/outside/prisma-source-limits.js'
import { createTestDatabase } from '../../support/test-database.js'

const at = new Date('2026-12-30T10:00:00Z')
const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

describe('the limits of the outside sources in the store', () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('outside_source_limits')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  afterEach(async () => {
    await database.outsideSourceLimit.deleteMany()
  })

  it('has no row at first, so that the limits of the code stand', async () => {
    expect(await new PrismaSourceLimits(database).all()).toEqual(new Map())
  })

  it('gives each row as a limit, a row with every part empty as a limit that is off, and a change from the next read', async () => {
    await database.outsideSourceLimit.createMany({
      data: [
        { source: 'tavily', perMinute: 30, perHour: 500, atOnce: 3, updatedAt: at },
        { source: 'bing.example', pauseFromMs: 1000, pauseToMs: 4000, updatedAt: at },
        { source: GOOGLE_NEWS_SOURCE, updatedAt: at }
      ]
    })
    const store = new PrismaSourceLimits(database)

    expect(await store.all()).toEqual(
      new Map([
        ['tavily', { pause: null, perMinute: 30, perHour: 500, atOnce: 3, tries: 3 }],
        [
          'bing.example',
          { pause: { fromMs: 1000, toMs: 4000 }, perMinute: null, perHour: null, atOnce: null, tries: 3 }
        ],
        [GOOGLE_NEWS_SOURCE, NO_LIMIT]
      ])
    )

    const limits = new SourceLimits(store, silent)
    expect(await limits.limitOf(GOOGLE_NEWS_SOURCE)).toEqual(NO_LIMIT)
    await database.outsideSourceLimit.delete({ where: { source: GOOGLE_NEWS_SOURCE } })
    limits.forget()
    expect(await limits.limitOf(GOOGLE_NEWS_SOURCE)).toEqual({ ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } })
  })

  it.each([
    ['a pause whose end is under its start', { pauseFromMs: 3000, pauseToMs: 1000 }],
    ['a pause with one end only', { pauseFromMs: 1000 }],
    ['a pause under 0', { pauseFromMs: -1, pauseToMs: 5 }],
    ['0 requests in a minute', { perMinute: 0 }],
    ['0 requests in an hour', { perHour: 0 }],
    ['0 requests at once', { atOnce: 0 }],
    ['no tries', { tries: 0 }],
    ['six tries', { tries: 6 }]
  ])('refuses %s', async (_case, part) => {
    await expect(
      database.outsideSourceLimit.create({ data: { source: 'example.com', updatedAt: at, ...part } })
    ).rejects.toThrow()
  })

  it('reads the number of tries of a source: three where a row says nothing, and from one to five where it does (28.2)', async () => {
    await database.outsideSourceLimit.createMany({
      data: [
        { source: 'one.example', tries: 1, updatedAt: at },
        { source: 'five.example', tries: 5, perMinute: 10, updatedAt: at },
        { source: 'default.example', updatedAt: at }
      ]
    })
    const limits = new SourceLimits(new PrismaSourceLimits(database), silent)

    expect((await limits.limitOf('one.example')).tries).toBe(1)
    expect(await limits.limitOf('five.example')).toEqual({ ...NO_LIMIT, perMinute: 10, tries: 5 })
    expect((await limits.limitOf('default.example')).tries).toBe(3)
    // A source with no row has the code's
    expect((await limits.limitOf('none.example')).tries).toBe(3)
  })

  it('writes the limit that an admin sets, with the tries, replaces it in place, and takes it away to put the default back (28.5)', async () => {
    const store = new PrismaSourceLimits(database)
    const limit = { pause: { fromMs: 500, toMs: 1500 }, perMinute: 30, perHour: 600, atOnce: 2, tries: 5 }

    await store.set('example.com', limit, at)
    expect((await store.all()).get('example.com')).toEqual(limit)
    await store.set('example.com', { ...NO_LIMIT, tries: 1 }, new Date(at.getTime() + 1000))

    expect((await store.all()).get('example.com')).toEqual({ ...NO_LIMIT, tries: 1 })
    expect(await database.outsideSourceLimit.count()).toBe(1)
    expect(await store.remove('example.com')).toBe(true)
    expect(await store.remove('example.com')).toBe(false)
    expect(await store.all()).toEqual(new Map())
  })

  it('refuses in the table itself a limit that the route would refuse, so that no other way writes one', async () => {
    const store = new PrismaSourceLimits(database)

    await expect(store.set('example.com', { ...NO_LIMIT, pause: { fromMs: 3000, toMs: 1000 } }, at)).rejects.toThrow()
    await expect(store.set('example.com', { ...NO_LIMIT, tries: 6 }, at)).rejects.toThrow()
    expect(await database.outsideSourceLimit.count()).toBe(0)
  })
})
