import { randomUUID } from 'node:crypto'
import { VERSION_AUTHOR } from '@quaerentor/contracts'
import type { UseToAdd } from '../../src/bot-versions/index.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots, type StoredBot } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { BotLibrary } from '../../src/library/application/bot-library.js'
import { Library } from '../../src/library/index.js'
import { PrismaLibraryReviewStore } from '../../src/library/infrastructure/prisma-library-review-store.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { inOrder as sequence } from './support/in-order.js'
import { createTestDatabase } from './support/test-database.js'

// Every change of a bot's sources is one version, written with it in one transaction under the hold of the bot's row, by the one who made it (I-207).
// Two changes at the same moment are two versions; the tests make the order known by holding the row until both wait for it.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-26T10:00:00Z')
const later = new Date('2026-12-26T11:00:00Z')
const feeds = [{ domain: 'news.example', url: 'https://news.example/rss' }]
const withFeed = {
  ...ownerConfiguration,
  sources: {
    ...ownerConfiguration.sources,
    sources: [{ id: 'rss', kind: 'rss' as const, enabled: true, maxCandidates: 10, feeds }]
  }
}

const bot = (): StoredBot => ({
  id: BOT,
  userId: ANN,
  name: 'News',
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration: ownerConfiguration,
  tokens: [],
  createdAt: at,
  updatedAt: at
})

describe('the change of a bot’s sources and its version, together', () => {
  let database: Database
  let drop: () => Promise<void>
  let repository: PrismaBotRepository
  let bots: Bots

  /** A site or a feed of the library, which no bot uses yet. */
  async function entry(kind: string, address: string, visibility = 'approved'): Promise<string> {
    const { id } = await database.libraryEntry.create({
      data: { id: randomUUID(), kind, address, name: address, visibility, createdAt: at, updatedAt: at }
    })
    return id
  }

  const found = (runId: string, entryId: string): UseToAdd[] => [
    { entryId, found: { runId, keptRuns: 3, topics: ['economy/rates'], feedLanguage: null } }
  ]

  const versions = async (): Promise<{ version: number; author: string; changes: string[] }[]> =>
    database.botVersion.findMany({
      where: { botId: BOT },
      orderBy: { version: 'asc' },
      select: { version: true, author: true, changes: true }
    })

  const sourcesOf = async (version: number): Promise<unknown> =>
    (await database.botVersion.findUniqueOrThrow({ where: { botId_version: { botId: BOT, version } } })).sources

  const changeOf = async (version: number): Promise<unknown> =>
    (await database.botVersion.findUniqueOrThrow({ where: { botId_version: { botId: BOT, version } } })).sourcesChange

  const inOrder = <T extends readonly (() => Promise<unknown>)[]>(...operations: T): ReturnType<typeof sequence<T>> =>
    sequence(database, BOT, ...operations)

  const byRun = (runId: string, entryId: string): (() => Promise<boolean>) => {
    return () => bots.changeSources(BOT, VERSION_AUTHOR.Service, { add: found(runId, entryId) })
  }

  const byHand = (entryId: string): (() => Promise<boolean>) => {
    return () => bots.changeSources(BOT, VERSION_AUTHOR.User, { add: [{ entryId }] })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('bot_sources_atomic')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, at)
  })

  beforeEach(async () => {
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    repository = new PrismaBotRepository(database)
    bots = new Bots(
      repository,
      new BotSchedules(new InMemoryJobQueue()),
      { now: () => later },
      randomUUID,
      largeLimits()
    )
    await repository.create(bot(), 10)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it.each([
    ['the run’s sites first', true],
    ['the change by hand first', false]
  ])(
    'makes two versions of a run’s sites and a site added by hand at the same moment, %s',
    async (_order, runFirst) => {
      const run = randomUUID()
      const [a, b, hand] = [
        await entry('outlet', 'a.example'),
        await entry('outlet', 'b.example'),
        await entry('domain', 'hand.example')
      ]
      const sites = (): Promise<boolean> =>
        bots.changeSources(BOT, VERSION_AUTHOR.Service, { add: [...found(run, a), ...found(run, b)] })

      await (runFirst ? inOrder(sites, byHand(hand)) : inOrder(byHand(hand), sites))

      const run2 = { kind: 'outlet', private: false }
      const runSites = [
        { ...run2, address: 'a.example' },
        { ...run2, address: 'b.example' }
      ]
      const handSite = { kind: 'domain', address: 'hand.example', private: false }
      expect(await versions()).toEqual([
        { version: 1, author: 'user', changes: [] },
        { version: 2, author: runFirst ? 'service' : 'user', changes: ['sources'] },
        { version: 3, author: runFirst ? 'user' : 'service', changes: ['sources'] }
      ])
      // Each version adds its own change alone, and the run is named by the sites that it found only
      expect(await changeOf(runFirst ? 2 : 3)).toEqual({
        added: runSites.map((site) => ({ ...site, runId: run })),
        removed: []
      })
      expect(await changeOf(runFirst ? 3 : 2)).toEqual({ added: [{ ...handSite, runId: null }], removed: [] })
      expect(await sourcesOf(3)).toEqual([handSite, ...runSites])
      expect(await database.libraryUse.count({ where: { botId: BOT } })).toBe(3)
    }
  )

  it('makes a version for each of two runs that end at the same moment, each naming its own run, and none for a run that finds nothing new', async () => {
    const [one, two] = [randomUUID(), randomUUID()]
    const [a, b] = [await entry('outlet', 'a.example'), await entry('outlet', 'b.example')]

    await inOrder(byRun(one, a), byRun(two, b))
    // The same site again: a run that finds nothing new makes none
    expect(await byRun(randomUUID(), a)()).toBe(false)

    expect(await versions()).toEqual([
      { version: 1, author: 'user', changes: [] },
      { version: 2, author: 'service', changes: ['sources'] },
      { version: 3, author: 'service', changes: ['sources'] }
    ])
    expect(await changeOf(2)).toMatchObject({ added: [{ address: 'a.example', runId: one }] })
    expect(await changeOf(3)).toMatchObject({ added: [{ address: 'b.example', runId: two }] })
    expect(await sourcesOf(2)).toEqual([{ kind: 'outlet', address: 'a.example', private: false }])
  })

  it.each([
    ['the run first', true],
    ['the save first', false]
  ])('keeps a save of the settings and a run’s sites apart as two versions, %s', async (_order, runFirst) => {
    const run = randomUUID()
    const site = await entry('outlet', 'found.example')
    const save = (): Promise<unknown> =>
      repository.saveVersion(ANN, BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, itemLimit: 7 },
        at: later
      })

    await (runFirst ? inOrder(byRun(run, site), save) : inOrder(save, byRun(run, site)))

    expect(await versions()).toEqual([
      { version: 1, author: 'user', changes: [] },
      runFirst
        ? { version: 2, author: 'service', changes: ['sources'] }
        : { version: 2, author: 'user', changes: ['settings'] },
      runFirst
        ? { version: 3, author: 'user', changes: ['settings'] }
        : { version: 3, author: 'service', changes: ['sources'] }
    ])
    // The save takes no source into its own version: it changes the settings and says so alone
    expect(await changeOf(runFirst ? 3 : 2)).toBeNull()
    expect(await changeOf(runFirst ? 2 : 3)).toMatchObject({ added: [{ address: 'found.example', runId: run }] })
  })

  it('writes a private feed with the settings that hold it, and takes it away with them, one version each', async () => {
    const feed = await entry('feed', 'https://news.example/rss', 'private')
    const added = await repository.saveVersion(ANN, BOT, {
      version: 1,
      configuration: withFeed,
      at: later,
      uses: { add: [{ entryId: feed }], setPrivate: [{ entryId: feed, private: true }] }
    })
    expect(added).toMatchObject({ version: 2 })
    const removed = await repository.saveVersion(ANN, BOT, {
      version: 2,
      configuration: ownerConfiguration,
      at: later,
      uses: { remove: [feed] }
    })

    expect(removed).toMatchObject({ version: 3 })
    expect(await versions()).toEqual([
      { version: 1, author: 'user', changes: [] },
      { version: 2, author: 'user', changes: ['settings', 'sources'] },
      { version: 3, author: 'user', changes: ['settings', 'sources'] }
    ])
    // No version stands between, showing the feed as not private
    expect(await sourcesOf(2)).toEqual([{ kind: 'feed', address: 'https://news.example/rss', private: true }])
    expect(await sourcesOf(3)).toEqual([])
    expect(await database.libraryUse.count({ where: { botId: BOT } })).toBe(0)
  })

  it('writes a private feed that the settings name by its address while their domain is another one, so that taking its mark off is a version (I-211)', async () => {
    const feed = await entry('feed', 'https://feeds.other.example/rss', 'approved')
    const named = {
      ...ownerConfiguration,
      sources: {
        ...ownerConfiguration.sources,
        sources: [
          {
            id: 'rss',
            kind: 'rss' as const,
            enabled: true,
            maxCandidates: 10,
            feeds: [{ domain: 'news.example', url: 'https://feeds.other.example/rss' }]
          }
        ]
      }
    }
    await repository.saveVersion(ANN, BOT, {
      version: 1,
      configuration: named,
      at: later,
      uses: { add: [{ entryId: feed }], setPrivate: [{ entryId: feed, private: true }] }
    })

    await bots.changeSources(BOT, VERSION_AUTHOR.User, { setPrivate: [{ entryId: feed, private: false }] })

    expect(await sourcesOf(2)).toEqual([{ kind: 'feed', address: 'https://feeds.other.example/rss', private: true }])
    // The feed is listed only while it is private, so taking the mark off is a version that loses it
    expect(await sourcesOf(3)).toEqual([])
    expect((await versions())[2]).toEqual({ version: 3, author: 'user', changes: ['sources'] })
  })

  it('leaves neither the source nor the version of a change that fails: a use of no entry, a save over a version that has passed', async () => {
    const site = await entry('outlet', 'a.example')

    await expect(
      bots.changeSources(BOT, VERSION_AUTHOR.User, { add: [{ entryId: site }, { entryId: randomUUID() }] })
    ).rejects.toThrow()
    const stale = await repository.saveVersion(ANN, BOT, {
      version: 1,
      configuration: { ...ownerConfiguration, itemLimit: 7 },
      at: later
    })
    expect(stale).toMatchObject({ version: 2 })
    // A save over version 1 is refused now, and its use of the site is not written
    const refused = await repository.saveVersion(ANN, BOT, {
      version: 1,
      configuration: { ...ownerConfiguration, itemLimit: 9 },
      at: later,
      uses: { add: [{ entryId: site }] }
    })

    expect(refused).toBe('stale-version')
    expect(await database.libraryUse.count({ where: { botId: BOT } })).toBe(0)
    expect(await versions()).toEqual([
      { version: 1, author: 'user', changes: [] },
      { version: 2, author: 'user', changes: ['settings'] }
    ])
  })

  it('makes a version of an admin for each bot that uses a feed whose address an admin changes, with its private feeds at the new address, and none for a public one (I-207)', async () => {
    const feed = await entry('feed', 'https://news.example/rss')
    await repository.saveVersion(ANN, BOT, {
      version: 1,
      configuration: withFeed,
      at: later,
      uses: { add: [{ entryId: feed }], setPrivate: [{ entryId: feed, private: true }] }
    })
    const store = new PrismaLibraryReviewStore(database)

    expect(await store.change(feed, { address: 'https://news.example/feed' }, later)).toBe('changed')
    // A name changes no source: no version
    await store.change(feed, { name: 'News' }, later)

    expect((await versions()).map(({ author, changes }) => [author, changes])).toEqual([
      ['user', []],
      ['user', ['settings', 'sources']],
      ['admin', ['sources']]
    ])
    expect(await sourcesOf(3)).toEqual([{ kind: 'feed', address: 'https://news.example/feed', private: true }])
  })

  it('writes nothing for a bot that is deleted', async () => {
    const site = await entry('outlet', 'a.example')
    await database.bot.update({ where: { id: BOT }, data: { deletedAt: later } })

    expect(await byHand(site)()).toBe(false)

    expect(await database.libraryUse.count({ where: { botId: BOT } })).toBe(0)
  })

  describe('by the library of a bot, over the real store', () => {
    let library: BotLibrary
    let shared: Library

    beforeEach(() => {
      const uses = new PrismaLibraryRepository(database)
      shared = new Library(uses, new InMemoryJobQueue(), { now: () => later }, randomUUID)
      library = new BotLibrary(
        bots,
        {
          settingsOfRun: () => Promise.reject(new Error('no draft')),
          saveCurrent: () => Promise.reject(new Error('no draft'))
        },
        shared,
        uses
      )
    })

    it('makes one version for a private feed added, and one for it taken away, with no version that shows it as not private', async () => {
      const owner = { id: ANN, language: 'en', timeZone: 'UTC' } as never
      const feed = { kind: 'feed' as const, address: 'https://news.example/rss', name: 'News', private: true }

      await library.add(owner, BOT, feed)
      await library.remove(owner, BOT, { kind: 'feed', address: 'https://news.example/rss' })

      expect(await versions()).toEqual([
        { version: 1, author: 'user', changes: [] },
        { version: 2, author: 'user', changes: ['settings', 'sources'] },
        { version: 3, author: 'user', changes: ['settings', 'sources'] }
      ])
      expect(await sourcesOf(2)).toEqual([{ kind: 'feed', address: 'https://news.example/rss', private: true }])
    })

    it('makes one version of a site marked private and its entry made private, and one for the mark taken off', async () => {
      const owner = { id: ANN, language: 'en', timeZone: 'UTC' } as never
      const site = { kind: 'outlet' as const, address: 'hand.example', name: 'hand.example', private: false }
      await library.add(owner, BOT, site)

      await library.mark(owner, BOT, { kind: 'outlet', address: 'hand.example', private: true })
      await library.mark(owner, BOT, { kind: 'outlet', address: 'hand.example', private: false })

      expect((await versions()).map(({ author, changes }) => [author, changes])).toEqual([
        ['user', []],
        ['user', ['sources']],
        ['user', ['sources']],
        ['user', ['sources']]
      ])
      expect(await sourcesOf(3)).toEqual([{ kind: 'outlet', address: 'hand.example', private: true }])
      expect(await sourcesOf(4)).toEqual([{ kind: 'outlet', address: 'hand.example', private: false }])
    })
  })
})
