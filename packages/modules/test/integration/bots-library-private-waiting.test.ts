import { randomUUID } from 'node:crypto'
import { VERSION_AUTHOR } from '@quaerentor/contracts'
import { RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import { holdBot } from '../../src/bot-versions/index.js'
import { BotsLibrary } from '../../src/bots-library/application/bots-library.js'
import { REVIEW_WRITE } from '../../src/bots-library/application/library-admin-store.js'
import type { Holding } from '../../src/bots-library/application/review-rules.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaLibraryAdminStore } from '../../src/bots-library/infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from '../../src/bots-library/infrastructure/prisma-library-runs.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { BotLibrary } from '../../src/library/application/bot-library.js'
import { Library } from '../../src/library/index.js'
import { PublicSources } from '../../src/library/application/public-sources.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { createTestDatabase } from './support/test-database.js'

// A source that its user marks private while an update waits for a review leaves that update, so that the approval does not publish it (I-210): a site, a feed
// (out of the settings of the snapshot too) and a site that the runs found, each at a first publishing and at an update, by the one rule of what is private.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const START = new Date('2026-12-26T10:00:00Z')
const FEED = 'https://news.example/rss'
const SITE = 'hand.example'
const FOUND = 'found.example'
/** A site that the runs found on the site of the feed: it is kept private with the feed. */
const FEED_SITE = 'news.example'
const OWNER = { id: ANN, language: 'en', timeZone: 'UTC' } as never

const withFeed = {
  ...ownerConfiguration,
  sources: {
    ...ownerConfiguration.sources,
    sources: [
      { id: 'web', kind: 'tavily' as const, enabled: true, maxCandidates: 5, searchesPerRun: 1, domains: [] },
      {
        id: 'rss',
        kind: 'rss' as const,
        enabled: true,
        maxCandidates: 10,
        feeds: [{ domain: 'news.example', url: FEED }]
      }
    ]
  }
}

describe('a source marked private while an update waits for a review (I-210)', () => {
  let database: Database
  let drop: () => Promise<void>
  let repository: PrismaBotRepository
  let botLibrary: BotLibrary
  let library: BotsLibrary
  let admin: PrismaLibraryAdminStore
  let notifier: RecordingNotifier
  let now: Date
  let holding: Holding

  const tick = (): Date => {
    now = new Date(now.getTime() + 60_000)
    return now
  }

  /** The sources that a snapshot lists, and the feeds of its settings. */
  const contentOf = (row: { sources: unknown; settings: unknown }): { sources: string[]; feeds: string[] } => ({
    sources: (row.sources as { address: string }[]).map(({ address }) => address).sort(),
    feeds: (row.settings as { sources: { sources: { feeds?: { url: string }[] }[] } }).sources.sources
      .flatMap(({ feeds }) => feeds ?? [])
      .map(({ url }) => url)
  })
  const snapshotOf = async (status: string): Promise<{ id: string; sources: string[]; feeds: string[] } | null> => {
    const row = await database.botSnapshot.findFirst({ where: { botId: BOT, status } })
    return row === null ? null : { id: row.id, ...contentOf(row) }
  }
  const waiting = (): Promise<{ id: string; sources: string[]; feeds: string[] } | null> => snapshotOf('waiting')
  const everyone = async (): Promise<{ sources: string[]; feeds: string[] } | null> => {
    const bot = await library.publicBot(BOT)
    return bot === null
      ? null
      : {
          sources: bot.settings.sources.map(({ address }) => address).sort(),
          feeds: bot.settings.searchSources.sources.flatMap((source) =>
            source.kind === 'rss' ? source.feeds.map(({ url }) => url) : []
          )
        }
  }
  /** What the admin reads on the page, and then decides on. */
  const read = async (): Promise<{ snapshotId: string | null; decidedAt: Date | null }> => {
    const profile = await database.botProfile.findUnique({ where: { botId: BOT } })
    return {
      snapshotId: (await waiting())?.id ?? (await snapshotOf('public'))?.id ?? null,
      decidedAt: profile?.reviewedAt ?? null
    }
  }
  const approve = (as: Awaited<ReturnType<typeof read>>): Promise<string> =>
    admin.approve(BOT, tick(), as).then(({ write }) => write)
  const mark = (kind: 'feed' | 'outlet' | 'domain', address: string, isPrivate = true): Promise<unknown> =>
    botLibrary.mark(OWNER, BOT, { kind, address, private: isPrivate })

  async function foundSite(address: string): Promise<void> {
    const run = randomUUID()
    await database.run.create({
      data: {
        id: run,
        botId: BOT,
        userId: ANN,
        botVersion: 1,
        trigger: RUN_TRIGGER.Scheduled,
        state: RUN_STATE.Published,
        stages: {},
        createdAt: START,
        updatedAt: START
      }
    })
    const { id } = await database.libraryEntry.create({
      data: {
        id: randomUUID(),
        kind: 'outlet',
        address,
        name: address,
        visibility: 'approved',
        createdAt: START,
        updatedAt: START
      }
    })
    await database.libraryUse.create({
      data: { botId: BOT, entryId: id, found: true, foundByRun: run, createdAt: START }
    })
    await repository.recordSources(BOT, { author: VERSION_AUTHOR.Service, at: tick() })
  }

  /** A bot with a feed, a site by hand and two sites that its runs found, whose publishing or update waits for a review. */
  async function waitingBot(kind: 'first publishing' | 'update'): Promise<void> {
    const stored = await repository.find(ANN, BOT)
    if (stored === null) throw new Error('no bot')
    await repository.saveVersion(ANN, BOT, { version: stored.version, configuration: withFeed, at: tick() })
    await botLibrary.add(OWNER, BOT, { kind: 'feed', address: FEED, name: 'News', private: false })
    await botLibrary.add(OWNER, BOT, { kind: 'outlet', address: SITE, name: SITE, private: false })
    await foundSite(FOUND)
    await foundSite(FEED_SITE)
    holding = { review: kind === 'first publishing', reviewUpdates: false, basis: 'unpaid', rule: null }
    const published = await library.update(ANN, BOT, { published: true })
    if (!published.ok) throw new Error(`not published: ${JSON.stringify(published.error)}`)
    if (kind === 'update') {
      const again = await repository.find(ANN, BOT)
      if (again === null) throw new Error('no bot')
      await repository.saveVersion(ANN, BOT, {
        version: again.version,
        configuration: { ...again.configuration, itemLimit: 7 },
        at: tick()
      })
      holding = { ...holding, reviewUpdates: true }
      const pressed = await library.updateSnapshot(ANN, BOT)
      if (!pressed.ok) throw new Error(`not updated: ${JSON.stringify(pressed.error)}`)
    }
  }

  const ALL_SOURCES = [FOUND, FEED_SITE, FEED, SITE].sort()

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_private_waiting')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    repository = new PrismaBotRepository(database)
    const uses = new PrismaLibraryRepository(database)
    botLibrary = new BotLibrary(
      new Bots(repository, new BotSchedules(new InMemoryJobQueue()), { now: () => now }, randomUUID, largeLimits()),
      {
        settingsOfRun: () => Promise.reject(new Error('no draft')),
        saveCurrent: () => Promise.reject(new Error('no draft'))
      },
      new Library(uses, new InMemoryJobQueue(), { now: () => now }, randomUUID),
      uses
    )
    notifier = new RecordingNotifier()
    library = new BotsLibrary(
      new PrismaBotsLibraryStore(database),
      new PrismaLibraryCounts(database),
      new PublicSources(uses),
      { now: () => now },
      { available: true, discardUnused: () => Promise.resolve() },
      new PrismaLibraryRuns(database),
      { holdingFor: () => Promise.resolve(holding) },
      notifier
    )
    admin = new PrismaLibraryAdminStore(database)
  })

  beforeEach(async () => {
    now = START
    notifier.admins.length = 0
    await database.run.deleteMany()
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, START)
    await database.user.update({ where: { id: ANN }, data: { name: 'Ann' } })
    await repository.create(
      {
        id: BOT,
        userId: ANN,
        name: 'News',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: ownerConfiguration,
        tokens: [],
        createdAt: START,
        updatedAt: START
      },
      10
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe.each(['first publishing', 'update'] as const)('at a %s', (kind) => {
    it('waits with every source before the mark', async () => {
      await waitingBot(kind)

      expect(await waiting()).toMatchObject({ sources: ALL_SOURCES, feeds: [FEED] })
    })

    it.each([
      ['a site by hand', 'outlet', SITE, [FOUND, FEED_SITE, FEED], [FEED]],
      ['a site that the runs found', 'outlet', FOUND, [FEED_SITE, FEED, SITE], [FEED]],
      // The feed leaves the settings of the snapshot as well, and the site that the runs found on its site goes with it
      ['a feed', 'feed', FEED, [FOUND, SITE], []]
    ] as const)(
      'takes %s out of the snapshot that waits, and the approval publishes none of it',
      async (_name, sourceKind, address, left, feeds) => {
        await waitingBot(kind)
        const before = await waiting()
        const told = notifier.admins.length

        await mark(sourceKind, address)

        const after = await waiting()
        expect(after).toMatchObject({ sources: [...left].sort(), feeds })
        // It is another snapshot, so that the page that an admin read before is refused, and no one is told a second time
        expect(after?.id).not.toBe(before?.id)
        expect(notifier.admins).toHaveLength(told)
        expect(await approve({ snapshotId: before?.id ?? null, decidedAt: null })).toBe(REVIEW_WRITE.Stale)
        expect(await waiting()).toMatchObject({ id: after?.id })

        expect(await approve(await read())).toBe(REVIEW_WRITE.Approved)
        expect(await everyone()).toEqual({ sources: [...left].sort(), feeds })
      }
    )

    it('leaves the snapshot that is public as it was, until the next update', async () => {
      await waitingBot(kind)
      if (kind === 'update') expect(await everyone()).toMatchObject({ sources: ALL_SOURCES })

      await mark('outlet', SITE)

      if (kind === 'update') expect(await everyone()).toMatchObject({ sources: ALL_SOURCES })
    })

    it('adds nothing to the snapshot when the mark is taken off, which reaches the public with the next update', async () => {
      await waitingBot(kind)
      await mark('outlet', SITE)
      const marked = await waiting()

      await mark('outlet', SITE, false)

      expect(await waiting()).toEqual(marked)
      expect(await approve(await read())).toBe(REVIEW_WRITE.Approved)
      expect(await everyone()).toMatchObject({ sources: [FOUND, FEED_SITE, FEED].sort() })
    })

    it('makes no new snapshot for a mark of a source that the snapshot does not hold', async () => {
      await waitingBot(kind)
      const before = await waiting()
      await botLibrary.add(OWNER, BOT, {
        kind: 'outlet',
        address: 'later.example',
        name: 'later.example',
        private: false
      })

      await mark('outlet', 'later.example')

      expect(await waiting()).toEqual(before)
    })
  })

  it('takes out a site that the runs found on the site of a feed whose use is gone, when the feed is marked', async () => {
    await waitingBot('first publishing')
    await database.libraryUse.deleteMany({ where: { botId: BOT, entry: { address: FEED_SITE } } })

    await mark('feed', FEED)

    expect(await waiting()).toMatchObject({ sources: [FOUND, SITE].sort(), feeds: [] })
  })

  it('takes out a feed whose url holds the bot’s own channel as the snapshot keeps it, by its site', async () => {
    await waitingBot('first publishing')
    const row = await database.botSnapshot.findFirstOrThrow({ where: { botId: BOT, status: 'waiting' } })
    const settings = row.settings as { sources: { sources: { feeds?: { url: string }[] }[] } }
    for (const source of settings.sources.sources) for (const feed of source.feeds ?? []) feed.url = `${FEED}/[channel]`
    await database.botSnapshot.update({ where: { id: row.id }, data: { settings: settings as never } })

    await mark('feed', FEED)

    expect(await waiting()).toMatchObject({ feeds: [] })
  })

  it('leaves a snapshot that cannot be read as it is, since nothing is shown of it', async () => {
    await waitingBot('first publishing')
    await database.botSnapshot.updateMany({ where: { botId: BOT, status: 'waiting' }, data: { settings: {} } })
    const before = await database.botSnapshot.findFirstOrThrow({ where: { botId: BOT, status: 'waiting' } })

    await mark('outlet', SITE)

    expect(await database.botSnapshot.findFirstOrThrow({ where: { botId: BOT, status: 'waiting' } })).toEqual(before)
  })

  it('reads an address that cannot be normalised, a kind and a state that it does not know, and still takes the private feed out', async () => {
    await waitingBot('first publishing')
    const row = await database.botSnapshot.findFirstOrThrow({ where: { botId: BOT, status: 'waiting' } })
    const settings = row.settings as { sources: { sources: { feeds?: { url: string; domain: string }[] }[] } }
    for (const source of settings.sources.sources) {
      source.feeds?.push({ url: 'http://plain.example/rss', domain: 'plain.example' })
    }
    await database.botSnapshot.update({ where: { id: row.id }, data: { settings: settings as never } })
    for (const [kind, address, visibility, isPrivate] of [
      ['odd', 'odd.example', 'odd', false],
      ['feed', 'not an address', 'approved', true]
    ] as const) {
      const { id } = await database.libraryEntry.create({
        data: { id: randomUUID(), kind, address, name: address, visibility, createdAt: START, updatedAt: START }
      })
      await database.libraryUse.create({ data: { botId: BOT, entryId: id, private: isPrivate, createdAt: START } })
    }

    await mark('feed', FEED)

    expect(await waiting()).toMatchObject({ feeds: ['http://plain.example/rss'] })
  })

  it('leaves a bot with no update that waits as it is', async () => {
    await waitingBot('update')
    await approve(await read())
    await database.botSnapshot.deleteMany({ where: { status: 'waiting' } })
    const snapshots = await database.botSnapshot.findMany({ where: { botId: BOT }, orderBy: { number: 'asc' } })

    await mark('outlet', SITE)

    expect(await database.botSnapshot.findMany({ where: { botId: BOT }, orderBy: { number: 'asc' } })).toEqual(
      snapshots
    )
  })

  it('leaves a bot that was never in the library as it is', async () => {
    await botLibrary.add(OWNER, BOT, { kind: 'outlet', address: SITE, name: SITE, private: false })

    await mark('outlet', SITE)

    expect(await database.botSnapshot.count({ where: { botId: BOT } })).toBe(0)
  })

  /** Holds the profile's row until every operation waits for it, which they then take in the order given. */
  async function atTheSameMoment(...operations: (() => Promise<unknown>)[]): Promise<void> {
    let release = (): void => undefined
    let locked = (): void => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    const holdingRow = new Promise<void>((resolve) => (locked = resolve))
    const blocker = database.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`select 1 from bot_profiles where bot_id = ${BOT}::uuid for update`
        locked()
        await gate
      },
      { timeout: 30_000, maxWait: 30_000 }
    )
    await holdingRow
    const running: Promise<unknown>[] = []
    try {
      for (const operation of operations) {
        running.push(operation())
        const until = Date.now() + 15_000
        for (;;) {
          const [row] = await database.$queryRaw<{ count: number }[]>`
            select count(*)::int as count from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`
          if ((row?.count ?? 0) >= running.length) break
          if (Date.now() > until) throw new Error('an operation does not wait')
          await new Promise((resolve) => setTimeout(resolve, 20))
        }
      }
    } finally {
      release()
      await blocker
    }
    await Promise.all(running)
  }

  it('refuses an approval of the page that was read before a mark made at the same moment, and publishes nothing of the source after it', async () => {
    await waitingBot('first publishing')
    const readBefore = await read()
    let written: string | undefined

    await atTheSameMoment(
      () => mark('outlet', SITE),
      () => approve(readBefore).then((write) => (written = write))
    )

    expect(written).toBe(REVIEW_WRITE.Stale)
    expect(await approve(await read())).toBe(REVIEW_WRITE.Approved)
    expect((await everyone())?.sources).not.toContain(SITE)
  })

  it('publishes what the admin read when the approval comes first, and the mark then changes nothing that is public until the next update', async () => {
    await waitingBot('first publishing')
    const readBefore = await read()
    let written: string | undefined

    await atTheSameMoment(
      () => approve(readBefore).then((write) => (written = write)),
      () => mark('outlet', SITE)
    )

    expect(written).toBe(REVIEW_WRITE.Approved)
    expect(await waiting()).toBeNull()
    expect((await everyone())?.sources).toContain(SITE)
  })

  it('holds the bot’s row before the profile’s, as a press does, so a mark and a press at the same moment end one after the other', async () => {
    await waitingBot('update')

    await Promise.all([
      mark('outlet', SITE),
      library.updateSnapshot(ANN, BOT),
      database.$transaction(async (transaction) => {
        await holdBot(transaction, BOT)
      })
    ])

    // Whichever came first, no snapshot that waits holds the source that is private now
    const row = await waiting()
    expect(row === null || !row.sources.includes(SITE)).toBe(true)
  })
})
