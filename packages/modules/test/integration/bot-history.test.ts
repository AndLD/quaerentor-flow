import { randomUUID } from 'node:crypto'
import { BOT_VERSIONS_PAGE_SIZE, VERSION_AREA, VERSION_AUTHOR, VERSION_MAKER } from '@quaerentor/contracts'
import { LIBRARY_KIND, normalizedAddress } from '@quaerentor/kernel'
import { BotHistory } from '../../src/bots/application/bot-history.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots, type StoredBot } from '../../src/bots/index.js'
import { PrismaBotHistoryStore } from '../../src/bots/infrastructure/prisma-bot-history-store.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { createTestDatabase } from './support/test-database.js'

// The history of a bot's versions (I-204), from the writes of I-202 and I-207 to the rows of the table and the opened version, in the real store.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BEN = '00000000-0000-4000-8000-00000000000b'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-26T10:00:00Z')
const later = new Date('2026-12-26T11:00:00Z')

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

describe('the history of the versions of a bot', () => {
  let database: Database
  let drop: () => Promise<void>
  let repository: PrismaBotRepository
  let bots: Bots
  let history: BotHistory

  async function entry(kind: string, address: string): Promise<string> {
    const { id } = await database.libraryEntry.create({
      data: { id: randomUUID(), kind, address, name: address, visibility: 'approved', createdAt: at, updatedAt: at }
    })
    return id
  }

  async function run(): Promise<string> {
    const id = randomUUID()
    await database.run.create({
      data: {
        id,
        botId: BOT,
        userId: ANN,
        botVersion: 1,
        trigger: 'scheduled',
        state: 'published',
        stages: {},
        createdAt: at,
        updatedAt: at
      }
    })
    return id
  }

  const save = (version: number, changes: Partial<typeof ownerConfiguration>, author?: 'admin'): Promise<unknown> =>
    repository.saveVersion(ANN, BOT, {
      version,
      configuration: { ...ownerConfiguration, ...changes },
      at: later,
      // A save names who made it, as the routes of the bots do (task 22.1): the owner here
      authorUserId: ANN,
      ...(author && { author })
    })

  beforeAll(async () => {
    const test = await createTestDatabase('bot_history')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, at)
    await createUser(database, BEN, at)
  })

  beforeEach(async () => {
    await database.run.deleteMany()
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
    history = new BotHistory(new PrismaBotHistoryStore(database))
    await repository.create(bot(), 10)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('tells a first version, and a change of the settings by its user, newest first, from a change to its row', async () => {
    await save(1, { itemLimit: 7 })

    const page = await history.page(ANN, BOT)

    expect(page?.next).toBeNull()
    expect(page?.versions).toEqual([
      {
        version: 2,
        at: later.toISOString(),
        // The first version has no list of changes, and the second has one: the first says nothing of who made it
        maker: VERSION_MAKER.User,
        byGuest: null,
        first: false,
        areas: [VERSION_AREA.Limits],
        unreadable: false
      },
      {
        version: 1,
        at: at.toISOString(),
        maker: VERSION_MAKER.Unknown,
        byGuest: null,
        first: true,
        areas: [],
        unreadable: false
      }
    ])
  })

  it('opens a version to what the place was and is', async () => {
    await save(1, { itemLimit: 7 })

    const detail = await history.detail(ANN, BOT, 2)

    expect(detail?.previous).toBe(1)
    expect(detail?.changes).toEqual([
      {
        area: VERSION_AREA.Limits,
        removed: [{ key: 'itemLimit', value: String(ownerConfiguration.itemLimit) }],
        added: [{ key: 'itemLimit', value: '7' }]
      }
    ])
  })

  it('tells a version with several changes, a new name, an admin’s version and an automatic one with its sites and the run', async () => {
    await save(1, { itemLimit: 7, language: 'en', tags: ['news'] })
    await bots.rename({ id: ANN, language: 'uk', timeZone: 'Europe/Kyiv' }, BOT, 'Daily')
    await save(3, { itemLimit: 9, language: 'en', tags: ['news'] }, VERSION_AUTHOR.Admin)
    const runId = await run()
    const erased = randomUUID()
    const [found, other] = [await entry('outlet', 'found.example'), await entry('outlet', 'other.example')]
    await bots.changeSources(BOT, VERSION_AUTHOR.Service, {
      add: [
        { entryId: found, found: { runId, keptRuns: 3, topics: [], feedLanguage: null } },
        { entryId: other, found: { runId: erased, keptRuns: 3, topics: [], feedLanguage: null } }
      ]
    })
    await bots.changeSources(BOT, VERSION_AUTHOR.User, { add: [{ entryId: await entry('domain', 'hand.example') }] })

    const page = await history.page(ANN, BOT)

    expect(page?.versions.map(({ version, maker, areas }) => [version, maker, areas])).toEqual([
      [6, VERSION_MAKER.User, [VERSION_AREA.Sources]],
      [5, VERSION_MAKER.Service, [VERSION_AREA.Sources]],
      [4, VERSION_MAKER.Admin, [VERSION_AREA.Limits]],
      [3, VERSION_MAKER.User, [VERSION_AREA.Name]],
      [2, VERSION_MAKER.User, [VERSION_AREA.Tags, VERSION_AREA.Language, VERSION_AREA.Limits]],
      [1, VERSION_MAKER.Unknown, []]
    ])
    const automatic = await history.detail(ANN, BOT, 5)
    expect(automatic?.sites).toEqual({
      known: true,
      added: [
        { kind: 'outlet', address: 'found.example', private: false, runId },
        // A run that was erased since is not named
        { kind: 'outlet', address: 'other.example', private: false, runId: null }
      ],
      removed: []
    })
  })

  it('says nothing of who made a version from before the list of changes, nor of its sites', async () => {
    await database.botVersion.create({
      data: {
        botId: BOT,
        version: 2,
        configuration: { ...ownerConfiguration, itemLimit: 3 },
        createdAt: later
      }
    })
    await database.bot.update({ where: { id: BOT }, data: { version: 2 } })

    const detail = await history.detail(ANN, BOT, 2)

    expect(detail).toMatchObject({ maker: VERSION_MAKER.Unknown, first: false, sites: { known: false } })
    expect(detail?.changes.map(({ area }) => area)).toEqual([VERSION_AREA.Limits])
  })

  it('leaves out the settings that a test run took from a draft, which have a number below 0', async () => {
    await database.botVersion.create({
      data: { botId: BOT, version: -3, configuration: { ...ownerConfiguration, itemLimit: 1 }, createdAt: later }
    })

    const page = await history.page(ANN, BOT)

    expect(page?.versions.map(({ version }) => version)).toEqual([1])
    expect(await history.detail(ANN, BOT, -3)).toBeNull()
    expect(await history.detail(ANN, BOT, 0)).toBeNull()
  })

  it('tells a version that this version of the service cannot read, and the one after it, with no changes', async () => {
    await database.botVersion.create({
      data: { botId: BOT, version: 2, configuration: { surprise: true }, createdAt: later, changes: ['settings'] }
    })
    await database.botVersion.create({
      data: { botId: BOT, version: 3, configuration: ownerConfiguration, createdAt: later, changes: ['settings'] }
    })
    await database.bot.update({ where: { id: BOT }, data: { version: 3 } })

    const page = await history.page(ANN, BOT)

    expect(page?.versions.map(({ version, unreadable, areas }) => [version, unreadable, areas])).toEqual([
      [3, true, []],
      [2, true, []],
      [1, false, []]
    ])
  })

  it('gives another user nothing, and nothing for a bot that is gone or has no such version', async () => {
    expect(await history.page(BEN, BOT)).toBeNull()
    expect(await history.detail(BEN, BOT, 1)).toBeNull()
    expect(await history.detail(ANN, BOT, 2)).toBeNull()
    expect(await history.page(ANN, 'not-an-id')).toBeNull()
    expect(await history.page(ANN, randomUUID())).toBeNull()

    await database.bot.update({ where: { id: BOT }, data: { deletedAt: later } })

    expect(await history.page(ANN, BOT)).toBeNull()
    // Without an owner, as the admin area reads, the bot that is gone is still not there, and any other is
    expect(await history.page(null, BOT)).toBeNull()
  })

  it('reads no version below 1 from the store, whatever it is asked', async () => {
    await database.botVersion.create({
      data: { botId: BOT, version: -2, configuration: ownerConfiguration, createdAt: later }
    })
    const store = new PrismaBotHistoryStore(database)

    expect(await store.findVersion(BOT, -2)).toBeNull()
    expect(await store.findVersion(BOT, 1)).toMatchObject({ version: 1 })
    expect(await store.runsThere(BOT, [])).toEqual(new Set())
  })

  it('reads any bot without an owner, as the admin area does', async () => {
    expect((await history.page(null, BOT))?.versions).toHaveLength(1)
  })

  it('pages the versions from the newest, each page naming where the next begins', async () => {
    const total = BOT_VERSIONS_PAGE_SIZE + 5
    await database.botVersion.createMany({
      data: Array.from({ length: total - 1 }, (_, index) => ({
        botId: BOT,
        version: index + 2,
        configuration: { ...ownerConfiguration, itemLimit: index + 2 },
        createdAt: later,
        changes: ['settings']
      }))
    })
    await database.bot.update({ where: { id: BOT }, data: { version: total } })

    const first = await history.page(ANN, BOT)
    const second = await history.page(ANN, BOT, first?.next ?? undefined)

    expect(first?.versions).toHaveLength(BOT_VERSIONS_PAGE_SIZE)
    expect(first?.versions[0]?.version).toBe(total)
    expect(first?.next).toBe(total - BOT_VERSIONS_PAGE_SIZE + 1)
    expect(second?.versions.map(({ version }) => version)).toEqual([5, 4, 3, 2, 1])
    expect(second?.next).toBeNull()
    expect(second?.versions.at(-1)).toMatchObject({ first: true, areas: [] })
    // The version that ends a page is told against the one that begins the next
    expect(first?.versions.at(-1)?.areas).toEqual([VERSION_AREA.Limits])
  })

  it('shows no value of a secret, a token or a key, and a private source marked so', async () => {
    const secret = 'sk-live-very-secret-value'
    const [item] = ownerConfiguration.topics[0]?.fixedItems ?? []
    if (item?.kind !== 'api') throw new Error('the owner’s configuration has an API item first')
    const [request, ...otherRequests] = item.requests
    if (request === undefined) throw new Error('the item has a request')
    const withKey = {
      ...ownerConfiguration,
      topics: ownerConfiguration.topics.map((topic, index) =>
        index === 0
          ? {
              ...topic,
              fixedItems: [
                {
                  ...item,
                  requests: [
                    ...[
                      {
                        ...request,
                        url: `https://user:${secret}@bank.gov.ua/path?key=${secret}`,
                        headers: { Authorization: `Bearer ${secret}`, 'X-Name': '{secret:NAME}' },
                        query: { key: secret },
                        body: { token: secret }
                      }
                    ],
                    ...otherRequests
                  ]
                }
              ]
            }
          : topic
      )
    }
    const url = `https://private.example/rss?token=${secret}`
    const address = normalizedAddress(LIBRARY_KIND.Feed, url) ?? url
    const feed = await entry('feed', address)
    const withFeed = {
      ...withKey,
      sources: {
        ...withKey.sources,
        sources: [
          {
            id: 'rss',
            kind: 'rss' as const,
            enabled: true,
            maxCandidates: 10,
            feeds: [{ domain: 'private.example', url }]
          }
        ]
      }
    }
    await repository.saveVersion(ANN, BOT, {
      version: 1,
      configuration: withKey,
      at: later,
      uses: { add: [{ entryId: feed }], setPrivate: [{ entryId: feed, private: true }] }
    })
    await repository.saveVersion(ANN, BOT, { version: 2, configuration: withFeed, at: later })
    await repository.saveVersion(ANN, BOT, { version: 3, configuration: { ...withFeed, itemLimit: 3 }, at: later })

    const told = JSON.stringify([
      await history.page(ANN, BOT),
      await history.detail(ANN, BOT, 2),
      await history.detail(ANN, BOT, 3)
    ])
    const marked = await history.detail(ANN, BOT, 3)

    expect(told).not.toContain(secret)
    expect(told).toContain('Authorization')
    expect(marked?.sites.added).toContainEqual({
      kind: 'feed',
      address: 'https://private.example/rss?…',
      private: true,
      runId: null
    })
  })

  it('tells an admin as private a feed that some version kept private and a later version removed, and an owner as before (I-218)', async () => {
    const url = 'https://was-private.example/inner/rss.xml'
    const address = normalizedAddress(LIBRARY_KIND.Feed, url) ?? url
    const feed = await entry('feed', address)
    const withFeed = {
      ...ownerConfiguration,
      sources: {
        ...ownerConfiguration.sources,
        sources: [
          {
            id: 'rss',
            kind: 'rss' as const,
            enabled: true,
            maxCandidates: 10,
            feeds: [{ domain: 'was-private.example', url }]
          }
        ]
      }
    }
    await repository.saveVersion(ANN, BOT, {
      version: 1,
      configuration: withFeed,
      at: later,
      uses: { add: [{ entryId: feed }] }
    })
    await repository.saveVersion(ANN, BOT, {
      version: 2,
      configuration: withFeed,
      at: later,
      uses: { setPrivate: [{ entryId: feed, private: true }] }
    })
    await repository.saveVersion(ANN, BOT, {
      version: 3,
      configuration: ownerConfiguration,
      at: later,
      uses: { remove: [feed] }
    })

    const marked = (lines: readonly { key: string; private?: boolean }[] | undefined): unknown =>
      lines?.find(({ key }) => key === 'feed')?.private
    const admin = await history.detail(null, BOT, 2)
    const owner = await history.detail(ANN, BOT, 2)

    // The admin area hides what is marked (AdminBotHistory); the owner's own history is not marked by what a later version did
    expect(marked(admin?.changes[0]?.added)).toBe(true)
    expect(marked(owner?.changes[0]?.added)).toBeUndefined()
  })
})
