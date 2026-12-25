import { randomUUID } from 'node:crypto'
import { BOT_STATE, COPY_LIMIT, FEED_STATE, LIBRARY_KIND, LIBRARY_VISIBILITY, SOURCE_KIND } from '@quaerentor/contracts'
import { type Clock, UNLIMITED } from '@quaerentor/kernel'
import { BotImages } from '../../src/bot-images/application/bot-images.js'
import { PrismaBotImageStore } from '../../src/bot-images/infrastructure/prisma-bot-image-store.js'
import { BotCopier, COPY_FAILURE } from '../../src/bots-library/application/bot-copier.js'
import { BotsLibrary } from '../../src/bots-library/application/bots-library.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaCopyStore } from '../../src/bots-library/infrastructure/prisma-copy-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from '../../src/bots-library/infrastructure/prisma-library-runs.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots, type BotOwner } from '../../src/bots/application/bots.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { Prisma } from '../../src/generated/prisma/client.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { CopiedSources } from '../../src/library/application/copied-sources.js'
import { PublicSources } from '../../src/library/application/public-sources.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { UserLimits } from '../../src/plans/application/user-limits.js'
import { PrismaLimitStore } from '../../src/plans/infrastructure/prisma-limit-store.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { MemoryFiles } from '../support/accounts/memory-files.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'
import { NEVER_REVIEWED, RecordingAdminNotices } from '../support/review.js'

const at = new Date('2026-12-24T10:00:00Z')
const clock: Clock = { now: () => at }
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const SOURCE = '00000000-0000-4000-8000-0000000000a1'
const owner = (id: string): BotOwner => ({ id, language: 'uk', timeZone: 'Europe/Kyiv' })

describe('the copy of a public bot (task 25.6)', () => {
  let database: Database
  let drop: () => Promise<void>
  let copier: BotCopier
  let library: BotsLibrary
  let limits: UserLimits
  let counts: PrismaLibraryCounts

  beforeAll(async () => {
    const test = await createTestDatabase('bot_copier')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    counts = new PrismaLibraryCounts(database)
    limits = new UserLimits(new PrismaLimitStore(database), clock)
    const repository = new PrismaLibraryRepository(database)
    library = new BotsLibrary(
      new PrismaBotsLibraryStore(database),
      counts,
      new PublicSources(repository),
      clock,
      new BotImages(new MemoryFiles(), new PrismaBotImageStore(database), clock, { warn: () => undefined }),
      new PrismaLibraryRuns(database),
      NEVER_REVIEWED,
      new RecordingAdminNotices()
    )
    const bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(new InMemoryJobQueue()),
      clock,
      randomUUID,
      limits
    )
    copier = new BotCopier(library, bots, limits, new CopiedSources(repository), new PrismaCopyStore(database), clock)
  })

  beforeEach(async () => {
    await database.botCopy.deleteMany()
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, at)
    await createUser(database, BOB, at)
    // A copier whose plan has room for the 8 topics of the fixture; the limits' own tests make a user with none
    await limits.setOverride(BOB, {
      bots: UNLIMITED,
      topicsPerBot: UNLIMITED,
      fixedItemsPerBot: UNLIMITED,
      retentionDays: UNLIMITED
    })
    await limits.setOverride(ANN, {
      bots: UNLIMITED,
      topicsPerBot: UNLIMITED,
      fixedItemsPerBot: UNLIMITED,
      retentionDays: UNLIMITED
    })
    await publicBot(SOURCE, ANN)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  /** A public bot of a user, made with the fixture's settings, with its destination and its keys' places. */
  async function publicBot(id: string, userId: string): Promise<void> {
    await database.bot.create({
      data: {
        id,
        userId,
        name: 'Space news',
        state: BOT_STATE.Active,
        runnerGroup: 'default',
        version: 1,
        createdAt: at,
        updatedAt: at
      }
    })
    await database.botVersion.create({
      data: { botId: id, version: 1, configuration: ownerConfiguration, createdAt: at }
    })
    const result = await library.update(userId, id, { published: true, anonymous: true, description: 'Above us' })
    if (!result.ok) throw new Error('the bot is published')
  }

  const botsOf = (userId: string): Promise<{ id: string; state: string }[]> =>
    database.bot.findMany({ where: { userId, deletedAt: null }, select: { id: true, state: true } })

  it('makes the user a paused bot of what the public sees, with no channel and no key, and counts the copy and its user once', async () => {
    const result = await copier.copy(owner(BOB), SOURCE)

    if (!result.ok) throw new Error('the copy is made')
    const [copy] = await botsOf(BOB)
    expect(copy).toEqual({ id: result.value.botId, state: BOT_STATE.Paused })
    const stored = await database.botVersion.findFirstOrThrow({ where: { botId: result.value.botId } })
    expect(stored.configuration).toMatchObject({ destinations: [], description: ownerConfiguration.description })
    expect(await database.botCopy.findMany()).toEqual([
      { copyBotId: result.value.botId, sourceBotId: SOURCE, userId: BOB, createdAt: at }
    ])
    expect(await database.botSecret.count()).toBe(0)
    expect((await counts.of([SOURCE])).get(SOURCE)).toEqual({ likes: 0, copies: 1, copiers: 1 })
  })

  it('counts two copies of one user as two copies and one user', async () => {
    await copier.copy(owner(BOB), SOURCE)
    await copier.copy(owner(BOB), SOURCE)

    expect(await botsOf(BOB)).toHaveLength(2)
    expect((await counts.of([SOURCE])).get(SOURCE)).toEqual({ likes: 0, copies: 2, copiers: 1 })
  })

  it('makes one copy of two presses at once, and of a press that comes again', async () => {
    const id = randomUUID()

    const both = await Promise.all([copier.copy(owner(BOB), SOURCE, id), copier.copy(owner(BOB), SOURCE, id)])
    const again = await copier.copy(owner(BOB), SOURCE, id)

    expect([...both, again].map((result) => result.ok && result.value.botId)).toEqual([id, id, id])
    expect(await botsOf(BOB)).toHaveLength(1)
    expect(await database.botCopy.count()).toBe(1)
  })

  it('makes one copy of two presses at once for a user whose plan has room for one bot', async () => {
    await limits.setOverride(BOB, { fixedItemsPerBot: UNLIMITED, retentionDays: UNLIMITED })
    await database.botVersion.updateMany({
      where: { botId: SOURCE },
      data: {
        configuration: {
          ...ownerConfiguration,
          topics: ownerConfiguration.topics.slice(0, 2),
          include: ownerConfiguration.include.slice(0, 2)
        }
      }
    })
    // What the copy takes is the snapshot: the user updates the bot in the library to the two topics
    expect((await library.updateSnapshot(ANN, SOURCE)).ok).toBe(true)
    const id = randomUUID()

    const both = await Promise.all([copier.copy(owner(BOB), SOURCE, id), copier.copy(owner(BOB), SOURCE, id)])

    expect(both.map((result) => result.ok)).toEqual([true, true])
    expect(await botsOf(BOB)).toHaveLength(1)
  })

  it('refuses to copy a bot of the user themself, and counts nothing', async () => {
    expect(await copier.copy(owner(ANN), SOURCE)).toEqual({ ok: false, error: COPY_FAILURE.Own })

    expect(await botsOf(ANN)).toHaveLength(1)
    expect(await database.botCopy.count()).toBe(0)
  })

  it('says before the copy that a plan with no room for another bot refuses it, and refuses the press too', async () => {
    await limits.setOverride(BOB, { topicsPerBot: UNLIMITED, fixedItemsPerBot: UNLIMITED, retentionDays: UNLIMITED })
    await publicBot(randomUUID(), BOB)
    await database.botProfile.updateMany({ where: { bot: { userId: BOB } }, data: { published: false } })

    expect(await copier.check(BOB, SOURCE)).toMatchObject({
      own: false,
      fits: false,
      breaches: [{ limit: COPY_LIMIT.Bots, needed: 2, allowed: 1 }]
    })
    expect(await copier.copy(owner(BOB), SOURCE)).toEqual({ ok: false, error: { limit: COPY_LIMIT.Bots } })
    expect(await botsOf(BOB)).toHaveLength(1)
    expect(await database.botCopy.count()).toBe(0)
  })

  it('says before the copy that a bot with more topics than the plan allows cannot be copied, and makes nothing', async () => {
    await limits.setOverride(BOB, { fixedItemsPerBot: UNLIMITED, retentionDays: UNLIMITED })

    expect(await copier.check(BOB, SOURCE)).toMatchObject({
      fits: false,
      breaches: [{ limit: COPY_LIMIT.TopicsPerBot, needed: ownerConfiguration.topics.length, allowed: 2 }]
    })
    expect(await copier.copy(owner(BOB), SOURCE)).toEqual({ ok: false, error: { limit: COPY_LIMIT.TopicsPerBot } })
    expect(await botsOf(BOB)).toHaveLength(0)
  })

  it('says before the copy which of the fixed items and the retention that the whole configuration holds pass the plan, and makes nothing', async () => {
    const fixed = ownerConfiguration.topics.reduce((sum, { fixedItems }) => sum + fixedItems.length, 0)
    await limits.setOverride(BOB, { topicsPerBot: UNLIMITED, fixedItemsPerBot: fixed - 1 })
    await database.botVersion.updateMany({
      where: { botId: SOURCE },
      data: { configuration: { ...ownerConfiguration, retention: { enabled: true, days: 30 } } }
    })
    expect((await library.updateSnapshot(ANN, SOURCE)).ok).toBe(true)

    expect(await copier.check(BOB, SOURCE)).toMatchObject({
      fits: false,
      breaches: [
        { limit: COPY_LIMIT.FixedItemsPerBot, needed: fixed, allowed: fixed - 1 },
        { limit: COPY_LIMIT.RetentionDays, needed: 30, allowed: 14 }
      ]
    })
    expect(await copier.copy(owner(BOB), SOURCE)).toEqual({ ok: false, error: { limit: COPY_LIMIT.FixedItemsPerBot } })
    expect(await botsOf(BOB)).toHaveLength(0)
  })

  it('tells a user whose plan has room that the copy fits, and the owner that the bot is theirs', async () => {
    expect(await copier.check(BOB, SOURCE)).toMatchObject({ own: false, fits: true, breaches: [] })
    expect(await copier.check(ANN, SOURCE)).toMatchObject({ own: true })
  })

  it('does not find a bot that stopped being public while the page was open, in the check or in the press', async () => {
    expect(await copier.check(BOB, SOURCE)).not.toBeNull()
    await database.botProfile.update({ where: { botId: SOURCE }, data: { blockedAt: at, blockedReason: 'spam' } })

    expect(await copier.check(BOB, SOURCE)).toBeNull()
    expect(await copier.copy(owner(BOB), SOURCE)).toEqual({ ok: false, error: COPY_FAILURE.NotFound })
    expect(await botsOf(BOB)).toHaveLength(0)
    expect(await database.botCopy.count()).toBe(0)
  })

  it('does not find a bot that was never public, or that is not there', async () => {
    const hidden = randomUUID()
    await publicBot(hidden, ANN)
    await database.botProfile.update({ where: { botId: hidden }, data: { published: false } })

    expect(await copier.copy(owner(BOB), hidden)).toEqual({ ok: false, error: COPY_FAILURE.NotFound })
    expect(await copier.copy(owner(BOB), randomUUID())).toEqual({ ok: false, error: COPY_FAILURE.NotFound })
    expect(await copier.copy(owner(BOB), 'not-an-id')).toEqual({ ok: false, error: COPY_FAILURE.NotFound })
  })

  it('takes the feeds of the bot, and of the library the sites and the feeds it shows for the bot, and no use it does not show', async () => {
    const entry = (
      kind: string,
      address: string,
      visibility: string,
      extra: Partial<Prisma.LibraryEntryCreateManyInput> = {}
    ): Prisma.LibraryEntryCreateManyInput & { id: string; address: string } => ({
      id: randomUUID(),
      kind,
      address,
      name: address,
      visibility,
      createdAt: at,
      updatedAt: at,
      ...extra
    })
    const shownFeed = entry(LIBRARY_KIND.Feed, 'https://news.example/rss.xml', LIBRARY_VISIBILITY.Approved, {
      feedState: FEED_STATE.Answering
    })
    const shownSite = entry(LIBRARY_KIND.Domain, 'sites.example', LIBRARY_VISIBILITY.Approved)
    const pending = entry(LIBRARY_KIND.Feed, 'https://pending.example/rss.xml', LIBRARY_VISIBILITY.Pending)
    const privateOne = entry(LIBRARY_KIND.Domain, 'private.example', LIBRARY_VISIBILITY.Private, { addedBy: ANN })
    const withQuery = entry(LIBRARY_KIND.Feed, 'https://query.example/rss?lang=uk', LIBRARY_VISIBILITY.Approved, {
      feedState: FEED_STATE.Answering
    })
    await database.libraryEntry.createMany({ data: [shownFeed, shownSite, pending, privateOne, withQuery] })
    await database.libraryUse.createMany({
      data: [shownFeed, shownSite, pending, privateOne, withQuery].map(({ id }) => ({
        entryId: id,
        botId: SOURCE,
        createdAt: at
      }))
    })
    // The live settings of the source read the feeds that the page may show
    const configuration = {
      ...ownerConfiguration,
      sources: {
        ...ownerConfiguration.sources,
        sources: [
          {
            id: 'rss',
            kind: SOURCE_KIND.Rss,
            enabled: true,
            maxCandidates: 30,
            feeds: [
              { domain: 'news.example', url: shownFeed.address },
              { domain: 'pending.example', url: pending.address },
              { domain: 'query.example', url: withQuery.address }
            ]
          }
        ]
      }
    }
    await database.botVersion.updateMany({ where: { botId: SOURCE }, data: { configuration } })
    // The copy is of what the public sees, which is the snapshot: its user updates the bot in the library
    expect((await library.updateSnapshot(ANN, SOURCE)).ok).toBe(true)

    const result = await copier.copy(owner(BOB), SOURCE)

    if (!result.ok) throw new Error('the copy is made')
    const stored = await database.botVersion.findFirstOrThrow({ where: { botId: result.value.botId } })
    const feeds = (stored.configuration as { sources: { sources: { kind: string; feeds?: { url: string }[] }[] } })
      .sources.sources
    // The copy has the feeds of the bot's own sources, each one of them; the library's uses are only those it shows
    expect(feeds.find(({ kind }) => kind === SOURCE_KIND.Rss)?.feeds).toEqual([
      { domain: 'news.example', url: shownFeed.address },
      { domain: 'pending.example', url: pending.address },
      { domain: 'query.example', url: withQuery.address }
    ])
    const uses = await database.libraryUse.findMany({ where: { botId: result.value.botId }, select: { entryId: true } })
    expect(uses.map(({ entryId }) => entryId).sort()).toEqual([shownFeed.id, shownSite.id].sort())
    // The sites that the copy took are in its first version, which is its only one (I-202)
    const versions = await database.botVersion.findMany({ where: { botId: result.value.botId } })
    expect(versions.map(({ version, author }) => [version, author])).toEqual([[1, 'user']])
    expect(versions[0]?.sources).toEqual([{ kind: shownSite.kind, address: shownSite.address, private: false }])
  })

  it('keeps a source that its user marked private in the snapshot until the update, counts the change as a difference, and leaves it out after (I-197, I-199)', async () => {
    const now = new Date('2026-12-24T10:00:00Z')
    const site = {
      id: randomUUID(),
      kind: LIBRARY_KIND.Domain,
      address: 'marked.example',
      name: 'marked.example',
      visibility: LIBRARY_VISIBILITY.Approved,
      createdAt: now,
      updatedAt: now
    }
    await database.libraryEntry.create({ data: site })
    await database.libraryUse.create({ data: { entryId: site.id, botId: SOURCE, createdAt: now } })
    expect((await library.updateSnapshot(ANN, SOURCE)).ok).toBe(true)
    const names = async (): Promise<string[]> =>
      ((await library.publicBot(SOURCE))?.settings.sources ?? []).map(({ address }) => address)
    const differences = async (): Promise<string[]> => {
      const profile = await library.profileOf(ANN, SOURCE)
      return profile.ok ? profile.value.snapshot.differences : []
    }
    expect(await names()).toEqual(['marked.example'])
    expect(await differences()).toEqual([])

    await database.libraryUse.update({
      where: { entryId_botId: { entryId: site.id, botId: SOURCE } },
      data: { private: true }
    })

    // The page and the copy still show the source, and the user is told that the update carries the change
    expect(await names()).toEqual(['marked.example'])
    expect(await differences()).toEqual(['sources'])
    await library.updateSnapshot(ANN, SOURCE)
    expect(await names()).toEqual([])
    expect(await differences()).toEqual([])
  })

  it('leaves a feed of the bot out of the page, the count and the copy when its use is private, and when its entry is, and shows the other (I-193)', async () => {
    const entry = (address: string, visibility: string): Prisma.LibraryEntryCreateManyInput & { id: string } => ({
      id: randomUUID(),
      kind: LIBRARY_KIND.Feed,
      address,
      name: address,
      visibility,
      feedState: FEED_STATE.Answering,
      createdAt: at,
      updatedAt: at
    })
    const marked = entry('https://marked.example/rss.xml', LIBRARY_VISIBILITY.Approved)
    const own = entry('https://own.example/rss.xml', LIBRARY_VISIBILITY.Private)
    const open = entry('https://open.example/rss.xml', LIBRARY_VISIBILITY.Approved)
    await database.libraryEntry.createMany({ data: [marked, own, open] })
    await database.libraryUse.createMany({
      data: [marked, own, open].map(({ id }) => ({
        entryId: id,
        botId: SOURCE,
        createdAt: at,
        private: id === marked.id
      }))
    })
    const feeds = [marked, own, open].map(({ address }) => ({ domain: new URL(address).hostname, url: address }))
    await database.botVersion.updateMany({
      where: { botId: SOURCE },
      data: {
        configuration: {
          ...ownerConfiguration,
          sources: {
            ...ownerConfiguration.sources,
            sources: [{ id: 'rss', kind: SOURCE_KIND.Rss, enabled: true, maxCandidates: 30, feeds }]
          }
        }
      }
    })
    expect((await library.updateSnapshot(ANN, SOURCE)).ok).toBe(true)

    const page = JSON.stringify((await library.publicBot(SOURCE))?.settings)
    const result = await copier.copy(owner(BOB), SOURCE)

    if (!result.ok) throw new Error('the copy is made')
    const copied = JSON.stringify(await database.botVersion.findFirstOrThrow({ where: { botId: result.value.botId } }))
    for (const text of [page, copied]) {
      expect(text).toContain('open.example')
      expect(text).not.toContain('marked.example')
      expect(text).not.toContain('own.example')
    }
  })

  it('knows no owner of a bot that is not there or was deleted', async () => {
    const store = new PrismaCopyStore(database)
    await database.bot.update({ where: { id: SOURCE }, data: { deletedAt: at } })

    expect(await store.ownerOf(randomUUID())).toBeNull()
    expect(await store.ownerOf(SOURCE)).toBeNull()
  })

  it('keeps the copy as it is when its source is changed, made private or erased', async () => {
    const result = await copier.copy(owner(BOB), SOURCE)
    if (!result.ok) throw new Error('the copy is made')

    await database.botProfile.update({ where: { botId: SOURCE }, data: { published: false } })
    await database.bot.delete({ where: { id: SOURCE } })

    expect(await botsOf(BOB)).toHaveLength(1)
    expect(
      (await database.botCopy.findUniqueOrThrow({ where: { copyBotId: result.value.botId } })).sourceBotId
    ).toBeNull()
  })
})
