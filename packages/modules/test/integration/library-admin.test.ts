import { randomUUID } from 'node:crypto'
import {
  FEED_MISSING,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  OUTLET_FEED_FILTER,
  type OutletFeedFilter
} from '@quaerentor/contracts'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import type { LibraryAdminStore } from '../../src/library/application/library-admin-store.js'
import { PrismaLibraryAdminStore } from '../../src/library/infrastructure/prisma-library-admin-store.js'
import { PrismaOutletRepository } from '../../src/library/infrastructure/prisma-outlet-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { createTestDatabase } from './support/test-database.js'

// The outlets of the library as the admin area reads and changes them (task 13.6), in the store.

const at = new Date('2026-12-23T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'

describe('the outlets in the admin area, in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: LibraryAdminStore

  const entry = async (kind: string, address: string, extra: Record<string, unknown> = {}): Promise<string> => {
    const id = randomUUID()
    await database.libraryEntry.create({
      data: {
        id,
        kind,
        address,
        name: address,
        visibility: LIBRARY_VISIBILITY.Pending,
        createdAt: at,
        updatedAt: at,
        ...extra
      }
    })
    return id
  }

  const use = async (
    entryId: string,
    botId: string,
    extra: { found?: boolean; keptRuns?: number; topics?: string[]; feedLanguage?: string } = {}
  ): Promise<void> => {
    await database.libraryUse.create({ data: { entryId, botId, createdAt: at, ...extra } })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('libraryadmin')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaLibraryAdminStore(database)
    await createUser(database, ANN, at)
    await database.bot.create({
      data: {
        id: BOT,
        userId: ANN,
        name: 'News',
        state: 'active',
        version: 1,
        runnerGroup: 'default',
        createdAt: at,
        updatedAt: at
      }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
  })

  it('lists the outlets and the domains by address, the private ones and the feeds left out, with their numbers', async () => {
    const shared = await entry(LIBRARY_KIND.Outlet, 'b.example')
    await entry(LIBRARY_KIND.Domain, 'a.example')
    await entry(LIBRARY_KIND.Outlet, 'mine.example', { visibility: LIBRARY_VISIBILITY.Private })
    await entry(LIBRARY_KIND.Feed, 'https://b.example/rss')
    await use(shared, BOT, { found: true, keptRuns: 4, topics: ['war', 'economy'] })
    const other = await database.bot.create({
      data: {
        id: randomUUID(),
        userId: ANN,
        name: 'Other',
        state: 'active',
        version: 1,
        runnerGroup: 'default',
        createdAt: at,
        updatedAt: at
      }
    })
    await use(shared, other.id, { keptRuns: 2, topics: ['war'] })

    const page = await store.page('', OUTLET_FEED_FILTER.Any, null, 10)
    expect(page.map(({ domain }) => domain)).toEqual(['a.example', 'b.example'])
    expect(page[1]).toMatchObject({ bots: 2, foundBy: 1, keptRuns: 6, topics: ['war', 'economy'], feed: null })
    expect((await store.page('', OUTLET_FEED_FILTER.Any, 'a.example', 10)).map(({ domain }) => domain)).toEqual([
      'b.example'
    ])
    expect(await store.page('', OUTLET_FEED_FILTER.Any, null, 1)).toHaveLength(1)
  })

  it('finds a part of a domain whatever its case, takes a % and a _ as characters, and keeps the outlets by their feed', async () => {
    const live = await entry(LIBRARY_KIND.Feed, 'https://news.example/rss', { feedState: FEED_STATE.Answering })
    const dead = await entry(LIBRARY_KIND.Feed, 'https://old.example/rss', { feedState: FEED_STATE.Dead })
    await entry(LIBRARY_KIND.Outlet, 'news.example', { feedId: live })
    await entry(LIBRARY_KIND.Outlet, 'old.example', { feedId: dead })
    await entry(LIBRARY_KIND.Outlet, 'bare.example', { feedMissing: FEED_MISSING.Refused })
    await entry(LIBRARY_KIND.Outlet, 'a_b.example')

    const domains = async (search: string, feed: OutletFeedFilter): Promise<string[]> =>
      (await store.page(search, feed, null, 10)).map(({ domain }) => domain)
    expect(await domains('NEWS', OUTLET_FEED_FILTER.Any)).toEqual(['news.example'])
    expect(await domains('_', OUTLET_FEED_FILTER.Any)).toEqual(['a_b.example'])
    expect(await domains('%', OUTLET_FEED_FILTER.Any)).toEqual([])
    expect(await domains('', OUTLET_FEED_FILTER.With)).toEqual(['news.example', 'old.example'])
    expect(await domains('', OUTLET_FEED_FILTER.Without)).toEqual(['a_b.example', 'bare.example'])
    expect(await domains('', OUTLET_FEED_FILTER.Dead)).toEqual(['old.example'])
    const [old] = await store.page('old', OUTLET_FEED_FILTER.Any, null, 10)
    expect(old?.feed).toMatchObject({ address: 'https://old.example/rss', state: 'dead', byHand: false })
    expect((await store.page('bare', OUTLET_FEED_FILTER.Any, null, 10))[0]).toMatchObject({ missing: 'refused' })
  })

  it('switches an outlet, and finds none of a private one or a feed', async () => {
    const id = await entry(LIBRARY_KIND.Outlet, 'a.example')
    expect(await store.setVisibility(id, LIBRARY_VISIBILITY.Pending, LIBRARY_VISIBILITY.Rejected, at)).toBe('written')
    expect(await store.find(id)).toMatchObject({ visibility: 'rejected' })
    // Written only from the state that was read: another state is a change, a private or missing entry is gone
    expect(await store.setVisibility(id, LIBRARY_VISIBILITY.Pending, LIBRARY_VISIBILITY.Approved, at)).toBe('changed')
    const mine = await entry(LIBRARY_KIND.Outlet, 'm.example', { visibility: 'private' })
    expect(await store.setVisibility(mine, LIBRARY_VISIBILITY.Pending, LIBRARY_VISIBILITY.Rejected, at)).toBe('gone')
    expect(await store.setVisibility(randomUUID(), LIBRARY_VISIBILITY.Pending, LIBRARY_VISIBILITY.Rejected, at)).toBe(
      'gone'
    )
    expect(await database.libraryEntry.findUnique({ where: { id: mine } })).toMatchObject({ visibility: 'private' })
    expect(await database.libraryEntry.findUnique({ where: { id } })).toMatchObject({ reviewedAt: at })
    expect(await store.find(await entry(LIBRARY_KIND.Outlet, 'p.example', { visibility: 'private' }))).toBeNull()
    expect(await store.find(await entry(LIBRARY_KIND.Feed, 'https://a.example/rss'))).toBeNull()
  })

  it('gives an outlet a feed by hand and takes it away, and a search that finds a feed makes it the search’s again', async () => {
    const id = await entry(LIBRARY_KIND.Outlet, 'a.example', { feedMissing: FEED_MISSING.Refused })
    const feed = await entry(LIBRARY_KIND.Feed, 'https://a.example/rss')
    await store.chooseFeed(id, feed, at)
    expect(await store.find(id)).toMatchObject({ feed: { id: feed, byHand: true }, missing: null })
    // An outlet that became private is not written
    const mine = await entry(LIBRARY_KIND.Outlet, 'm.example', {
      visibility: 'private',
      feedMissing: FEED_MISSING.Refused
    })
    expect(await store.chooseFeed(mine, feed, at)).toBe(false)
    expect(await store.takeFeed(mine, at)).toBe(false)
    expect(await database.libraryEntry.findUnique({ where: { id: mine } })).toMatchObject({
      feedId: null,
      feedMissing: FEED_MISSING.Refused
    })

    await store.takeFeed(id, at)
    expect(await store.find(id)).toMatchObject({ feed: null, missing: 'removed' })
    // The feed stays in the library
    expect(await database.libraryEntry.findUnique({ where: { id: feed } })).not.toBeNull()

    await store.chooseFeed(id, feed, at)
    await new PrismaOutletRepository(database).setFeed(id, { feedId: feed }, at)
    expect(await store.find(id)).toMatchObject({ feed: { byHand: false } })
  })

  it('says whose a bot is, and nothing of one that is deleted or not there', async () => {
    expect(await store.ownerOf(BOT)).toBe(ANN)
    expect(await store.ownerOf(randomUUID())).toBeNull()
    await database.bot.update({ where: { id: BOT }, data: { deletedAt: at } })
    expect(await store.ownerOf(BOT)).toBeNull()
    await database.bot.update({ where: { id: BOT }, data: { deletedAt: null } })
  })

  it('finds an outlet to search whether or not a bot wants its feed, in the bot’s language or else Ukrainian', async () => {
    const outlets = new PrismaOutletRepository(database)
    const wanted = await entry(LIBRARY_KIND.Outlet, 'a.example')
    await use(wanted, BOT, { feedLanguage: 'en' })
    const unwanted = await entry(LIBRARY_KIND.Outlet, 'b.example')
    expect(await outlets.toSearch(wanted)).toMatchObject({ domain: 'a.example', language: 'en' })
    expect(await outlets.toSearch(unwanted)).toMatchObject({
      domain: 'b.example',
      language: 'uk',
      feed: { failedChecks: null }
    })
    expect(await outlets.toSearch(await entry(LIBRARY_KIND.Outlet, 'p.example', { visibility: 'private' }))).toBeNull()
    expect(await outlets.toSearch(randomUUID())).toBeNull()
  })
})
