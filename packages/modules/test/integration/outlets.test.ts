import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { randomUUID } from 'node:crypto'
import { type BotConfiguration, LIBRARY_TASK } from '@quaerentor/contracts'
import { STAGE } from '@quaerentor/kernel'
import { UserKeys } from '../../src/accounts/index.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import type { Prisma } from '../../src/generated/prisma/client.js'
import { FindFeeds } from '../../src/library/application/find-feeds.js'
import { FindOutlets } from '../../src/library/application/find-outlets.js'
import { LibraryOutlets } from '../../src/library/application/library-outlets.js'
import { Library } from '../../src/library/index.js'
import { HomepageFeedFinder } from '../../src/library/infrastructure/homepage-feed-finder.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { PrismaOutletRepository } from '../../src/library/infrastructure/prisma-outlet-repository.js'
import { PrismaOutletSettingsStore } from '../../src/library/infrastructure/prisma-outlet-settings-store.js'
import { createLogger } from '../../src/logging/index.js'
import { CANDIDATE_FATE, type CandidateRecord, Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { BotSources } from '../../src/search/application/bot-sources.js'
import { SearchStage } from '../../src/search/application/search-stage.js'
import { HttpSearchers } from '../../src/search/infrastructure/http-searchers.js'
import { doorOf } from '../support/search/test-door.js'
import { GuardedFeedReader } from '../../src/search/infrastructure/rss/guarded-feed-reader.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { RecordingQueue } from '../support/memory-runs.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { FakeWeb, rssOf } from '../support/search/fake-web.js'
import { createTestDatabase } from './support/test-database.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { runKeysOf } from '../support/run-keys.js'
import { OPEN_TOPIC_GATE } from '../support/open-topic-gate.js'

// The outlets of the runs (I-43), from the candidates that a run kept to the feeds that the next one reads, in the store: every request to a
// site goes through the guarded requests, whose answers are the pages of the test.

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const DAY = 24 * 3_600_000
const start = new Date('2026-12-02T12:00:00Z')

describe("the outlets that a bot's runs find", () => {
  const log = createLogger({ service: 'runner', level: 'silent' })
  let database: Database
  let drop: () => Promise<void>
  let now: Date
  const clock = { now: () => now }
  let web: FakeWeb
  let queue: RecordingQueue
  let runs: Runs
  let bots: Bots
  let library: Library
  let feeds: FindFeeds
  let settings: PrismaOutletSettingsStore
  let outlets: FindOutlets
  let search: SearchStage
  let botId: string
  /** The bots the finder asked the bots library to let follow. */
  let followed: string[]

  /** The bot of Ann with one source, its own feeds, and the numbers of the outlets that a test sets. */
  const configurationOf = (changes: Partial<BotConfiguration['sources']> = {}): BotConfiguration => ({
    ...ownerConfiguration,
    lookBackHours: 168,
    sources: {
      sources: [{ id: 'rss', kind: 'rss', enabled: true, maxCandidates: 100, feeds: [] }],
      blocked: [],
      leaveOutRussia: false,
      outlets: { minKeptRuns: 1, maxAdded: 30, findFeeds: true, addByItself: true, neverAdd: [] },
      ...changes
    }
  })

  async function createBot(changes: Partial<BotConfiguration['sources']> = {}): Promise<void> {
    const created = await bots.create(ANN, { name: 'News', configuration: configurationOf(changes) })
    if (!created.ok) throw new Error('the bot was not created')
    botId = created.value.id
  }

  const candidate = (source: string): CandidateRecord => ({
    topicId: 'economy',
    query: 'курс',
    title: 'НБУ зберіг облікову ставку',
    link: `https://${source}/a`,
    source,
    summary: '',
    publishedAt: start,
    foundBy: ['tavily'],
    fate: CANDIDATE_FATE.Found
  })

  /** A run that found news of these hosts and kept it, or did not, taken to the end of its writing. */
  async function runThatKept(hosts: readonly string[], dropped: readonly string[] = []): Promise<string> {
    now = new Date(now.getTime() + DAY)
    const started = await runs.runNow(ANN, botId)
    if (!started.ok) throw new Error(`the run did not start: ${started.error}`)
    const { id } = started.value
    await runs.begin(id, STAGE.Search)
    await runs.recordCandidates(id, [...hosts, ...dropped].map(candidate))
    await runs.judgeCandidates(id, [
      ...hosts.map((_host, position) => ({
        position,
        fate: position === 0 ? CANDIDATE_FATE.Taken : CANDIDATE_FATE.SameEvent,
        keptIn: { topicId: 'economy', partId: 'rates' }
      })),
      ...dropped.map((_host, index) => ({ position: hosts.length + index, fate: CANDIDATE_FATE.OutOfScope }))
    ])
    await runs.complete(id, STAGE.Search)
    await runs.begin(id, STAGE.Writing)
    await runs.complete(id, STAGE.Writing, 'rejected')
    return id
  }

  type UseRow = Prisma.LibraryUseGetPayload<{ include: { entry: { include: { feed: true } } } }>
  type OutletRow = Prisma.LibraryEntryGetPayload<{ include: { feed: true } }>

  const outletsOfBot = (): Promise<UseRow[]> =>
    database.libraryUse.findMany({ where: { botId }, include: { entry: { include: { feed: true } } } })

  beforeAll(async () => {
    const test = await createTestDatabase('outlets')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, start)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    await database.libraryEntry.deleteMany()
    await database.run.deleteMany()
    await database.outletSettings.deleteMany()
    now = start
    web = new FakeWeb()
    queue = new RecordingQueue()
    const limits = largeLimits()
    // The search services of a new bot are off: with the room that a new bot has for its queries (I-256) Google News would search, which these tests do not look at
    bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(queue),
      clock,
      randomUUID,
      limits,
      undefined,
      undefined,
      () => Promise.resolve({ googleNews: false, bingNews: false })
    )
    runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      queue,
      clock,
      randomUUID,
      { pauseAfterFailures: 3 },
      limits,
      new RecordingNotifier()
    )
    const store = new PrismaOutletRepository(database)
    const entries = new PrismaLibraryRepository(database)
    library = new Library(entries, queue, clock, randomUUID)
    settings = new PrismaOutletSettingsStore(database)
    feeds = new FindFeeds(store, entries, new HomepageFeedFinder(web.requests), clock, randomUUID, log, settings)
    followed = []
    outlets = new FindOutlets(
      runs,
      bots,
      library,
      store,
      feeds,
      {
        follow: (id) => {
          followed.push(id)
          return Promise.resolve()
        }
      },
      log,
      settings
    )
    search = new SearchStage(
      runs,
      bots,
      new BotSources(
        runKeysOf(
          new UserKeys(
            new PrismaApiKeyRepository(database),
            new FakeCipher(),
            new RecordingNotifier(),
            new MemoryBotKeys()
          )
        ),
        new HttpSearchers('http://127.0.0.1:1', doorOf(new GuardedFeedReader(web.requests)), log),
        new LibraryOutlets(store),
        log
      ),
      new RecordingNotifier(),
      OPEN_TOPIC_GATE
    )
  })

  it('are read by the second run through the feed that the first one discovered, and join the library', async () => {
    web.pages.set('https://news.example/', '<a href="/rss/all">RSS</a>')
    web.pages.set('https://news.example/rss/all', rssOf('news.example', ['Її курс: НБУ підвищив ставку'], start))
    await createBot()
    const first = await runThatKept(['www.news.example', 'city.news.example'], ['dropped.example'])
    expect(queue.sent.at(-1)).toMatchObject({
      queue: 'library',
      payload: { task: LIBRARY_TASK.FindOutlets, runId: first }
    })

    await outlets.update(first)

    const [use, ...others] = await outletsOfBot()
    expect(others).toEqual([])
    expect(use).toMatchObject({
      found: true,
      keptRuns: 1,
      topics: ['economy/rates'],
      foundByRun: first,
      entry: {
        kind: 'outlet',
        address: 'news.example',
        visibility: 'pending',
        addedBy: ANN.id,
        feed: { kind: 'feed', address: 'https://news.example/rss/all', feedState: 'answering' }
      }
    })
    expect(queue.sent.at(-1)?.payload).toEqual({
      task: LIBRARY_TASK.ProposeTags,
      entryId: use?.entryId,
      userId: ANN.id
    })

    now = new Date(now.getTime() + DAY)
    const second = await runs.runNow(ANN, botId)
    const runId = second.ok ? second.value.id : ''
    await search.handle(runId, true)
    expect(web.asked.at(-1)).toBe('https://news.example/rss/all')
    expect((await database.run.findUniqueOrThrow({ where: { id: runId } })).stages).toMatchObject({
      search: { state: 'done' }
    })
  })

  it('gives the candidates of the feed to the run, under the name of the outlet', async () => {
    web.pages.set('https://news.example/feed', rssOf('news.example', ['Курс: НБУ підвищив ставку'], start))
    await createBot()
    await outlets.update(await runThatKept(['news.example']))
    // The window of a run begins where the last one ended: the item is of the time after it
    const item = new Date(now.getTime() + 3_600_000)
    web.pages.set('https://news.example/feed', rssOf('news.example', ['Курс: НБУ підвищив ставку'], item))
    now = new Date(now.getTime() + DAY)
    const run = await runs.runNow(ANN, botId)
    const runId = run.ok ? run.value.id : ''
    await search.handle(runId, true)

    const found = await runs.candidatesOf(runId)
    expect(found.length).toBeGreaterThan(0)
    expect(new Set(found.flatMap(({ foundBy }) => foundBy))).toEqual(new Set(['rss:news.example']))
  })

  let askedBefore = 0

  /** The candidates of the second run of a bot whose first run kept `news.example`, whose feed has an item of the time after it (I-239). */
  async function candidatesOfSecondRun(changes: Partial<BotConfiguration['sources']>): Promise<string[]> {
    web.pages.set('https://news.example/feed', rssOf('news.example', ['Курс: НБУ підвищив ставку'], start))
    await createBot(changes)
    await outlets.update(await runThatKept(['news.example']))
    askedBefore = web.asked.length
    web.pages.set(
      'https://news.example/feed',
      rssOf('news.example', ['Курс: НБУ підвищив ставку'], new Date(now.getTime() + 3_600_000))
    )
    now = new Date(now.getTime() + DAY)
    const run = await runs.runNow(ANN, botId)
    const runId = run.ok ? run.value.id : ''
    await search.handle(runId, true)
    return (await runs.candidatesOf(runId)).flatMap(({ foundBy }) => foundBy)
  }

  it('are read through a source of feeds that the run makes, when the bot has none, and nothing is written into its settings (I-239)', async () => {
    const found = await candidatesOfSecondRun({ sources: [] })

    expect(found.length).toBeGreaterThan(0)
    expect(new Set(found)).toEqual(new Set(['rss:news.example']))
    const stored = await bots.read(ANN, botId)
    // The bot names no source, so it has the search services that a new bot is given (28.7) and no source of feeds: nothing was written into it
    expect(stored.ok && stored.value.configuration.sources.sources.map(({ kind }) => kind)).toEqual([
      'google-news-rss',
      'bing-news-rss'
    ])
  })

  it('are not read while the bot has a source of feeds that its user switched off (I-239)', async () => {
    const off = { id: 'rss', kind: 'rss' as const, enabled: false, maxCandidates: 30, feeds: [] }

    expect(await candidatesOfSecondRun({ sources: [off] })).toEqual([])
    expect(web.asked.slice(askedBefore)).toEqual([])
  })

  it('are only those kept in enough runs, up to the cap, never a blocked or a rejected one', async () => {
    await createBot({
      blocked: ['blocked.example'],
      outlets: { minKeptRuns: 2, maxAdded: 1, findFeeds: false, addByItself: true, neverAdd: ['never.example'] }
    })
    const rejected = await library.add(ANN.id, {
      kind: 'outlet',
      address: 'a-rejected.example',
      name: 'x',
      private: false
    })
    if (rejected.ok) await library.review(rejected.value.id, false)
    const hosts = ['b-one.example', 'c-two.example', 'a-rejected.example', 'blocked.example', 'never.example']
    await outlets.update(await runThatKept(hosts))
    expect(await outletsOfBot()).toEqual([])

    await outlets.update(await runThatKept(hosts))
    expect((await outletsOfBot()).map(({ entry, keptRuns }) => [entry.address, keptRuns])).toEqual([
      ['b-one.example', 2]
    ])
    expect(web.asked).toEqual([])

    await outlets.update(await runThatKept(['b-one.example']))
    expect((await outletsOfBot()).map(({ keptRuns }) => keptRuns)).toEqual([3])
  })

  it('have no feed over HTTP, keep why, and are searched again after a week; a silent feed gives way to a new one', async () => {
    web.pages.set(
      'https://news.example/',
      '<link rel="alternate" type="application/rss+xml" href="http://news.example/plain.xml">'
    )
    await createBot()
    await outlets.update(await runThatKept(['news.example']))
    const outlet = (): Promise<OutletRow> =>
      database.libraryEntry.findFirstOrThrow({ where: { kind: 'outlet' }, include: { feed: true } })
    expect(await outlet()).toMatchObject({ feed: null, feedMissing: 'none', feedSearchedAt: now })
    expect(web.asked.every((address) => address.startsWith('https://'))).toBe(true)

    const asked = web.asked.length
    web.pages.set('https://news.example/rss', rssOf('news.example', ['Її курс']))
    await feeds.searchDue()
    expect(web.asked).toHaveLength(asked)
    now = new Date(now.getTime() + 7 * DAY)
    await feeds.searchDue()
    expect(await outlet()).toMatchObject({ feed: { address: 'https://news.example/rss' }, feedMissing: null })

    // The daily check found the feed silent: a search that finds none leaves it, and one that finds another takes that
    await database.libraryEntry.updateMany({ where: { kind: 'feed' }, data: { failedChecks: 1 } })
    web.pages.delete('https://news.example/rss')
    now = new Date(now.getTime() + 7 * DAY)
    await feeds.searchDue()
    expect(await outlet()).toMatchObject({ feed: { address: 'https://news.example/rss' } })
    web.pages.set('https://news.example/feed', rssOf('news.example', ['Її курс']))
    now = new Date(now.getTime() + 7 * DAY)
    await feeds.searchDue()
    expect(await outlet()).toMatchObject({ feed: { address: 'https://news.example/feed' } })
  })

  it('are searched by one runner, and want no feed of an outlet whose feed the bot has itself', async () => {
    const store = new PrismaOutletRepository(database)
    await createBot({
      sources: [
        {
          id: 'rss',
          kind: 'rss',
          enabled: true,
          maxCandidates: 100,
          feeds: [{ domain: 'www.own.example', url: 'https://own.example/rss' }]
        }
      ]
    })
    await outlets.update(await runThatKept(['own.example', 'other.example']))
    expect((await store.wantingFeeds()).map(({ domain, language }) => [domain, language])).toEqual([
      ['other.example', 'uk']
    ])
    const [{ entryId } = { entryId: '' }] = await store.wantingFeeds()
    const later = new Date(now.getTime() + 8 * DAY)
    const claims = [store.claimSearch(entryId, now, later), store.claimSearch(entryId, now, later)]
    expect((await Promise.all(claims)).sort()).toEqual([false, true])
  })

  it("stay with the bot when its user changes the bot's set, and a feed that died is read no more", async () => {
    web.pages.set('https://news.example/rss', rssOf('news.example', ['Її курс']))
    await createBot()
    await outlets.update(await runThatKept(['news.example']))
    await library.useBy(ANN.id, botId, [])
    const active = new LibraryOutlets(new PrismaOutletRepository(database))
    expect(await active.activeOf(botId)).toEqual([
      { domain: 'news.example', feedUrl: 'https://news.example/rss', byHand: false }
    ])

    await database.libraryEntry.updateMany({ where: { kind: 'feed' }, data: { feedState: 'dead' } })
    expect(await active.activeOf(botId)).toEqual([{ domain: 'news.example', byHand: false }])
    await library.review((await outletsOfBot())[0]?.entryId ?? '', false)
    expect(await active.activeOf(botId)).toEqual([])
  })

  it('make one version of the bot by the service for the sites that one run found, naming the run, and none when a run finds none (I-202)', async () => {
    await createBot({ outlets: { minKeptRuns: 1, maxAdded: 30, findFeeds: false, addByItself: true, neverAdd: [] } })
    const first = await runThatKept(['b.example', 'a.example'])
    await outlets.update(first)

    const newest = await database.botVersion.findMany({ where: { botId }, orderBy: { version: 'asc' } })
    expect(newest.map(({ version, author, changes }) => [version, author, changes])).toEqual([
      [1, 'user', []],
      [2, 'service', ['sources']]
    ])
    expect(newest[1]?.sources).toEqual([
      { kind: 'outlet', address: 'a.example', private: false },
      { kind: 'outlet', address: 'b.example', private: false }
    ])
    expect(newest[1]?.sourcesChange).toMatchObject({
      added: [
        { address: 'a.example', runId: first },
        { address: 'b.example', runId: first }
      ],
      removed: []
    })
    // The cabinet names the run that found them
    const repository = new PrismaBotRepository(database)
    expect((await repository.automaticVersions(botId, 5))[0]?.change.added.map(({ runId }) => runId)).toEqual([
      first,
      first
    ])
    // The run that found them was made without them, and the version it took is the first
    expect((await database.run.findUniqueOrThrow({ where: { id: first } })).botVersion).toBe(1)

    // A run that finds nothing new leaves the bot as it is; one that finds a site makes the next version
    await outlets.update(await runThatKept(['a.example']))
    expect(await database.botVersion.count({ where: { botId } })).toBe(2)
    const third = await runThatKept(['c.example'])
    await outlets.update(third)
    expect(
      (await database.botVersion.findMany({ where: { botId }, orderBy: { version: 'asc' } })).map(
        ({ author }) => author
      )
    ).toEqual(['user', 'service', 'service'])
    expect((await database.bot.findUniqueOrThrow({ where: { id: botId } })).version).toBe(3)
    expect((await database.run.findUniqueOrThrow({ where: { id: third } })).botVersion).toBe(2)
  })

  it('make a version for each of two runs that end at once, and leave the sites of both in the newest one (I-202)', async () => {
    await createBot({ outlets: { minKeptRuns: 1, maxAdded: 30, findFeeds: false, addByItself: true, neverAdd: [] } })
    const first = await runThatKept(['one.example'])
    const second = await runThatKept(['two.example'])

    await Promise.all([outlets.update(first), outlets.update(second)])

    const newest = await database.botVersion.findFirstOrThrow({ where: { botId }, orderBy: { version: 'desc' } })
    expect(newest.sources).toEqual([
      { kind: 'outlet', address: 'one.example', private: false },
      { kind: 'outlet', address: 'two.example', private: false }
    ])
    // The sites are those that the runs of the bot kept, so the first update to run may add both; each is named with a run that ended
    const found = (await database.botVersion.findMany({ where: { botId, author: 'service' } })).flatMap(
      (version) => (version.sourcesChange as { added: { address: string; runId: string }[] }).added
    )
    expect(found.map(({ address }) => address).sort()).toEqual(['one.example', 'two.example'])
    for (const { runId } of found) expect([first, second]).toContain(runId)
  })

  it('ask the bots library, after the sites are recorded, to let the public snapshot follow, and a refusal of it never fails the finding (I-203)', async () => {
    await createBot({ outlets: { minKeptRuns: 1, maxAdded: 30, findFeeds: false, addByItself: true, neverAdd: [] } })
    const first = await runThatKept(['a.example'])
    await outlets.update(first)
    // Asked on every update, with nothing new as well: a site written by an update that failed before is followed by the next one
    await outlets.update(await runThatKept(['a.example']))
    expect(followed).toEqual([botId, botId])

    const warned: Record<string, unknown>[] = []
    const failing = new FindOutlets(
      runs,
      bots,
      library,
      new PrismaOutletRepository(database),
      feeds,
      { follow: () => Promise.reject(new Error('the library is down')) },
      Object.assign(Object.create(log) as typeof log, {
        warn: (details: Record<string, unknown>) => warned.push(details)
      }),
      settings
    )
    await failing.update(await runThatKept(['b.example']))

    expect(await database.botVersion.count({ where: { botId, author: 'service' } })).toBe(2)
    expect(warned).toEqual([expect.objectContaining({ botId, error: 'Error: the library is down' })])
  })

  describe('and the two settings that stop the bots from taking new ones (28.8)', () => {
    const botOff = { minKeptRuns: 1, maxAdded: 30, findFeeds: true, addByItself: false, neverAdd: [] }

    it("add no site while the bot's own checkbox is off, and add it once the checkbox is on again", async () => {
      await createBot({ outlets: botOff })
      await outlets.update(await runThatKept(['news.example']))
      expect(await outletsOfBot()).toEqual([])
      expect(await database.botVersion.count({ where: { botId, author: 'service' } })).toBe(0)
      expect(web.asked).toEqual([])

      const bot = await bots.read(ANN, botId)
      if (!bot.ok) throw new Error('no bot was read')
      const { configuration } = bot.value
      await bots.update(ANN, botId, {
        version: bot.value.version,
        configuration: {
          ...configuration,
          sources: { ...configuration.sources, outlets: { ...configuration.sources.outlets, addByItself: true } }
        }
      })
      await outlets.update(await runThatKept(['news.example']))
      expect((await outletsOfBot()).map(({ entry }) => entry.address)).toEqual(['news.example'])
    })

    it("add no site while the service's switch is off, whatever the bot's checkbox says, and the bot's choice works again when it is on", async () => {
      await createBot()
      await settings.save(false, now)
      await outlets.update(await runThatKept(['news.example']))
      expect(await outletsOfBot()).toEqual([])
      expect(await database.botVersion.count({ where: { botId, author: 'service' } })).toBe(0)

      await settings.save(true, now)
      await outlets.update(await runThatKept(['news.example']))
      expect((await outletsOfBot()).map(({ entry }) => entry.address)).toEqual(['news.example'])
    })

    it("add nothing with both off, and with the service's switch off a bot whose checkbox is off stays off when it is on again", async () => {
      await createBot({ outlets: botOff })
      await settings.save(false, now)
      await outlets.update(await runThatKept(['news.example']))
      await settings.save(true, now)
      await outlets.update(await runThatKept(['news.example']))
      expect(await outletsOfBot()).toEqual([])
    })

    it('take nothing away: the sites that the bot has stay, are counted and are read, and no feed is searched for them while either is off', async () => {
      web.pages.set('https://news.example/', '<a href="/rss/all">RSS</a>')
      web.pages.set('https://news.example/rss/all', rssOf('news.example', ['Курс: НБУ підвищив ставку'], start))
      await createBot()
      await outlets.update(await runThatKept(['news.example']))
      const [before] = await outletsOfBot()
      expect(before).toMatchObject({ found: true, keptRuns: 1, feedLanguage: 'uk' })
      expect(before?.entry.feed?.address).toBe('https://news.example/rss/all')

      await settings.save(false, now)
      await outlets.update(await runThatKept(['news.example', 'other.example']))
      const [after, ...others] = await outletsOfBot()
      expect(others).toEqual([])
      // It is still the bot's, counted again and with its feed, which the next run reads; only the search for feeds is stopped for it
      expect(after).toMatchObject({ entryId: before?.entryId, found: true, keptRuns: 2, feedLanguage: null })
      expect(after?.entry.feed?.address).toBe('https://news.example/rss/all')
      const asked = web.asked.length
      await feeds.searchDue()
      expect(web.asked).toHaveLength(asked)
    })

    it('read the feeds that a bot found while both are off, as it did', async () => {
      web.pages.set('https://news.example/', '<a href="/rss/all">RSS</a>')
      web.pages.set('https://news.example/rss/all', rssOf('news.example', ['Курс: НБУ підвищив ставку'], start))
      await createBot()
      await outlets.update(await runThatKept(['news.example']))
      await settings.save(false, now)
      const item = new Date(now.getTime() + 3_600_000)
      web.pages.set('https://news.example/rss/all', rssOf('news.example', ['Курс: НБУ підвищив ставку'], item))
      now = new Date(now.getTime() + DAY)
      const run = await runs.runNow(ANN, botId)
      const runId = run.ok ? run.value.id : ''
      await search.handle(runId, true)
      expect(new Set((await runs.candidatesOf(runId)).flatMap(({ foundBy }) => foundBy))).toEqual(
        new Set(['rss:news.example'])
      )
    })

    it('never add again a site that its user took off the bot, with both settings on', async () => {
      await createBot()
      await outlets.update(await runThatKept(['news.example']))
      const [use] = await outletsOfBot()
      if (use === undefined) throw new Error('the site was not added')
      await bots.changeSources(botId, 'user', { remove: [use.entryId], dismiss: ['news.example'] }, ANN.id)
      expect(await outletsOfBot()).toEqual([])

      await outlets.update(await runThatKept(['news.example', 'kept.example']))
      expect((await outletsOfBot()).map(({ entry }) => entry.address)).toEqual(['kept.example'])
    })

    it('add again a site that was lost with an erased run, which no user took off', async () => {
      await createBot()
      await outlets.update(await runThatKept(['news.example']))
      const [use] = await outletsOfBot()
      if (use === undefined) throw new Error('the site was not added')
      await bots.changeSources(botId, 'service', { remove: [use.entryId] })
      await outlets.update(await runThatKept(['news.example']))
      expect((await outletsOfBot()).map(({ entry }) => entry.address)).toEqual(['news.example'])
    })
  })

  it('are none of a run that is not there', async () => {
    await outlets.update(randomUUID())
    expect(await database.libraryEntry.count()).toBe(0)
  })
})
