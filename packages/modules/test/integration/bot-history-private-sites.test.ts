import { randomUUID } from 'node:crypto'
import { type BotConfiguration, VERSION_AUTHOR } from '@quaerentor/contracts'
import { LIBRARY_KIND, normalizedAddress } from '@quaerentor/kernel'
import { AdminBotHistory } from '../../src/admin-bots/application/admin-bot-history.js'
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

// The three cases that still told an admin of a private source in the history of a bot's versions (I-219), in the real store: the site that the runs found on
// the site of a private feed, a private site named in a list of domains, and a private feed whose address changed on its site. The owner still reads their own.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-27T10:00:00Z')
const later = new Date('2026-12-27T11:00:00Z')

const FEED_SITE = 'feed-site.example'
const FEED = `https://${FEED_SITE}/inner/rss.xml`
const MOVED_FEED = `https://${FEED_SITE}/moved/rss.xml`
/** The address moved to another host, the settings keeping the domain of the feed's site. */
const PROXIED_FEED = 'https://proxy-host.example/proxied/rss.xml'
const PRIVATE_SITE = 'private-site.example'
const OPEN_FEED = 'https://open-feed.example/news/rss.xml'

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

/** The settings with the feeds, the lists of domains and the search that the cases name. */
const configurationOf = (feedUrl: string, domain = new URL(feedUrl).hostname): BotConfiguration => ({
  ...ownerConfiguration,
  sources: {
    ...ownerConfiguration.sources,
    sources: [
      {
        id: 'rss',
        kind: 'rss' as const,
        enabled: true,
        maxCandidates: 10,
        feeds: [
          { domain, url: feedUrl },
          { domain: 'open-feed.example', url: OPEN_FEED }
        ]
      },
      {
        id: 'tavily-private',
        kind: 'tavily' as const,
        enabled: true,
        maxCandidates: 10,
        searchesPerRun: 1,
        domains: [`news.${PRIVATE_SITE}`, 'searched-with-it.example']
      },
      {
        id: 'tavily-open',
        kind: 'tavily' as const,
        enabled: true,
        maxCandidates: 10,
        searchesPerRun: 1,
        domains: ['searched.example']
      }
    ],
    blocked: [PRIVATE_SITE, `sub.${PRIVATE_SITE}`, 'blocked.example'],
    outlets: { ...ownerConfiguration.sources.outlets, neverAdd: [`deep.sub.${PRIVATE_SITE}`, 'never-added.example'] }
  }
})

describe('the history of a bot whose private sources are told in three more places (I-219)', () => {
  let database: Database
  let drop: () => Promise<void>
  let repository: PrismaBotRepository
  let bots: Bots
  let history: BotHistory
  let admin: AdminBotHistory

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

  /** What the admin is given for every version and page of the bot, as the raw bodies. */
  async function adminTexts(): Promise<string> {
    const page = await admin.page(BOT)
    const versions = page?.versions.map(({ version }) => version) ?? []
    const details = await Promise.all(versions.map((version) => admin.detail(BOT, version)))
    return JSON.stringify([page, ...details])
  }

  async function ownerTexts(): Promise<string> {
    const page = await history.page(ANN, BOT)
    const details = await Promise.all((page?.versions ?? []).map(({ version }) => history.detail(ANN, BOT, version)))
    return JSON.stringify([page, ...details])
  }

  beforeAll(async () => {
    const test = await createTestDatabase('bot_history_private_sites')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, at)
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
    admin = new AdminBotHistory(history, { between: () => Promise.resolve([]) })
    await repository.create(bot(), 10)
    await seed()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  /**
   * Version 2: a private feed, a private site, a site chosen by hand and the lists. Version 3: the service adds the site of the private feed, and another site,
   * as the runs found them. Versions 4 and 5: the feed's address changes on its site, and then to another host under the same domain, by the bot's route.
   */
  async function seed(): Promise<void> {
    const feedAddress = normalizedAddress(LIBRARY_KIND.Feed, FEED) ?? FEED
    const [feed, site, chosen] = [
      await entry('feed', feedAddress),
      await entry('outlet', PRIVATE_SITE),
      await entry('domain', 'chosen.example')
    ]
    await repository.saveVersion(ANN, BOT, {
      version: 1,
      configuration: configurationOf(FEED),
      at: later,
      uses: {
        add: [{ entryId: feed }, { entryId: site }, { entryId: chosen }],
        setPrivate: [
          { entryId: feed, private: true },
          { entryId: site, private: true }
        ]
      }
    })
    const runId = await run()
    const [onFeedSite, elsewhere] = [await entry('outlet', FEED_SITE), await entry('outlet', 'elsewhere.example')]
    await bots.changeSources(BOT, VERSION_AUTHOR.Service, {
      add: [
        { entryId: onFeedSite, found: { runId, keptRuns: 3, topics: [], feedLanguage: null } },
        { entryId: elsewhere, found: { runId, keptRuns: 3, topics: [], feedLanguage: null } }
      ]
    })
    await repository.saveVersion(ANN, BOT, { version: 3, configuration: configurationOf(MOVED_FEED), at: later })
    await repository.saveVersion(ANN, BOT, {
      version: 4,
      configuration: configurationOf(PROXIED_FEED, FEED_SITE),
      at: later
    })
  }

  it('tells an admin the site that the runs found on the site of a private feed as private, in the page and in the version', async () => {
    const texts = await adminTexts()
    const found = (await admin.detail(BOT, 3))?.sites.added

    expect(texts).not.toContain(FEED_SITE)
    expect(found).toContainEqual({ kind: 'outlet', address: '', private: true, runId: expect.any(String) as string })
    expect(found).toContainEqual(
      expect.objectContaining({ kind: 'outlet', address: 'elsewhere.example', private: false })
    )
  })

  it('tells an admin a private site that a list names as private, and the sites that no one keeps private as they are', async () => {
    const texts = await adminTexts()
    const lines = (await admin.detail(BOT, 2))?.changes.find(({ area }) => area === 'sources')?.added ?? []

    expect(texts).not.toContain(PRIVATE_SITE)
    // Nothing of the line of the search that names it, since one text holds its domains
    expect(texts).not.toContain('searched-with-it.example')
    for (const key of ['blocked', 'neverAdd']) {
      expect(
        lines.filter((line) => line.key === key).map(({ value, private: isPrivate }) => [value, isPrivate])
      ).toEqual(expect.arrayContaining([['', true]]))
    }
    for (const open of [
      'blocked.example',
      'never-added.example',
      'searched.example',
      'chosen.example',
      'open-feed.example'
    ]) {
      expect(texts).toContain(open)
    }
  })

  it('tells an admin a private feed whose address changed on its site as private, in both of its addresses', async () => {
    const texts = await adminTexts()
    const lines = (await admin.detail(BOT, 4))?.changes.find(({ area }) => area === 'sources')

    expect(texts).not.toContain('/moved/')
    expect(texts).not.toContain('proxy-host.example')
    expect(texts).not.toContain('/proxied/')
    expect(texts).not.toContain('/inner/')
    expect(lines?.removed).toContainEqual({ key: 'feed', value: '', private: true })
    expect(lines?.added).toContainEqual({ key: 'feed', value: '', private: true })
    expect(texts).toContain(OPEN_FEED)
  })

  it('shows the owner all of them, as their own history was', async () => {
    const texts = await ownerTexts()

    for (const own of [FEED_SITE, PRIVATE_SITE, '/inner/', '/moved/', '/proxied/', 'searched-with-it.example']) {
      expect(texts).toContain(own)
    }
    expect(
      (await history.detail(ANN, BOT, 2))?.changes
        .flatMap(({ added }) => added)
        .some((item) => item.key === 'blocked' && item.private === true)
    ).toBe(false)
  })
})
