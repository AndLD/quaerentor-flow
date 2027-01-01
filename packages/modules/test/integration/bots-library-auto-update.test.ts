import { randomUUID } from 'node:crypto'
import { VERSION_AUTHOR } from '@quaerentor/contracts'
import { RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import { AutomaticUpdate } from '../../src/bots-library/application/automatic-update.js'
import { BotsLibrary } from '../../src/bots-library/application/bots-library.js'
import type { Holding } from '../../src/bots-library/application/review-rules.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from '../../src/bots-library/infrastructure/prisma-library-runs.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PublicSources } from '../../src/library/application/public-sources.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { PrismaRunEraser } from '../../src/publishing/infrastructure/prisma-run-eraser.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { inOrder } from './support/in-order.js'
import { createTestDatabase } from './support/test-database.js'

// A bot in the library that follows the sources its runs find (I-203), over the store: the four cases of the checkbox, the press, what the public does not
// see, the review, a press and an automatic update at once, and a bot that is taken out, blocked or not public.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const START = new Date('2026-12-25T10:00:00Z')

describe('a bot in the library that follows the sources its runs find', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository
  let library: BotsLibrary
  let notifier: RecordingNotifier
  let now: Date
  let reviewUpdates = false
  let version: number

  const review = {
    holdingFor: (): Promise<Holding> => Promise.resolve({ review: false, reviewUpdates, basis: 'unpaid', rule: null })
  }

  /** The days pass, so that each save is at a moment of its own. */
  const tick = (): Date => {
    now = new Date(now.getTime() + 60_000)
    return now
  }

  /** The sites that the public sees of the bot. */
  const publicSites = async (): Promise<string[]> =>
    ((await library.publicBot(BOT))?.settings.sources ?? []).map(({ address }) => address).sort()

  const profile = async (): Promise<
    NonNullable<Awaited<ReturnType<BotsLibrary['profileOf']>> & { ok: true }>['value']
  > => {
    const read = await library.profileOf(ANN, BOT)
    if (!read.ok) throw new Error('no profile')
    return read.value
  }

  /** What a run's finding of a site does: the use is written, the service makes a version of it, and the follower is asked. */
  async function find(
    address: string,
    change: { run?: string; private?: boolean; visibility?: string; kind?: string; follow?: boolean } = {}
  ): Promise<string> {
    // A site that a run found names the run: with none, the service would not own the version that records it (I-202)
    const run = change.run ?? (await quietRun())
    const entry = await database.libraryEntry.create({
      data: {
        id: randomUUID(),
        kind: change.kind ?? 'domain',
        address,
        name: address,
        visibility: change.visibility ?? 'approved',
        createdAt: START,
        updatedAt: START
      }
    })
    await database.libraryUse.create({
      data: {
        botId: BOT,
        entryId: entry.id,
        found: true,
        foundByRun: run,
        private: change.private ?? false,
        createdAt: START
      }
    })
    await bots.recordSources(BOT, { author: VERSION_AUTHOR.Service, at: tick() })
    if (change.follow !== false) await library.follow(BOT)
    return entry.id
  }

  /** A run that made no post, which finds a site. */
  async function quietRun(): Promise<string> {
    const id = randomUUID()
    await database.run.create({
      data: {
        id,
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
    return id
  }

  /** A change of the bot's settings by its user, which makes a version. */
  async function save(change: Partial<typeof ownerConfiguration>, name?: string): Promise<void> {
    const stored = await bots.find(ANN, BOT)
    if (stored === null) throw new Error('no bot')
    await bots.saveVersion(ANN, BOT, {
      version: stored.version,
      configuration: { ...stored.configuration, ...change },
      ...(name !== undefined && { name }),
      at: tick()
    })
  }

  /** A run that published a post, made with the version of the bot that was newest then. */
  async function addRun(day: number, botVersion: number): Promise<void> {
    await database.run.create({
      data: {
        id: randomUUID(),
        botId: BOT,
        userId: ANN,
        botVersion,
        trigger: RUN_TRIGGER.Scheduled,
        state: RUN_STATE.Published,
        stages: {},
        createdAt: new Date(Date.UTC(2026, 11, day, 8, 30)),
        updatedAt: new Date(Date.UTC(2026, 11, day, 8, 30))
      }
    })
    await database.delivery.create({
      data: {
        runId: (
          await database.run.findFirstOrThrow({ where: { botId: BOT, botVersion }, orderBy: { createdAt: 'desc' } })
        ).id,
        destinationId: 'main',
        botId: BOT,
        chat: '@secret_channel_77',
        messages: [{ kind: 'text', body: `Post of day ${String(day)}`, id: 1 }],
        state: 'delivered',
        createdAt: new Date(Date.UTC(2026, 11, day, 8, 30)),
        updatedAt: new Date(Date.UTC(2026, 11, day, 8, 30))
      }
    })
  }

  const shownDays = async (): Promise<number[]> =>
    ((await library.publicRuns(BOT))?.runs ?? []).map(({ day }) => Number(day.slice(8, 10))).sort((a, b) => a - b)

  const snapshots = (): Promise<{ status: string; botVersion: number }[]> =>
    database.botSnapshot.findMany({
      where: { botId: BOT },
      orderBy: { number: 'asc' },
      select: { status: true, botVersion: true }
    })

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_auto_update')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
    notifier = new RecordingNotifier()
    library = new BotsLibrary(
      new PrismaBotsLibraryStore(database),
      new PrismaLibraryCounts(database),
      new PublicSources(new PrismaLibraryRepository(database)),
      { now: () => now },
      { available: true, discardUnused: () => Promise.resolve() },
      new PrismaLibraryRuns(database),
      review,
      notifier
    )
  })

  beforeEach(async () => {
    now = START
    reviewUpdates = false
    notifier.admins.length = 0
    await database.delivery.deleteMany()
    await database.run.deleteMany()
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, START)
    await database.user.update({ where: { id: ANN }, data: { name: 'Ann' } })
    await bots.create(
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
    const published = await library.update(ANN, BOT, { published: true })
    if (!published.ok) throw new Error(`not published: ${JSON.stringify(published.error)}`)
    version = 1
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('with the checkbox on, which is how every bot starts', () => {
    it('is on by default, and a bot of the library has its public snapshot updated at once by a found site, with no press', async () => {
      expect((await profile()).autoUpdate).toBe(true)
      await addRun(26, 1)

      await find('found.example')
      await addRun(27, 2)

      expect(await publicSites()).toEqual(['found.example'])
      expect(await snapshots()).toEqual([
        { status: 'earlier', botVersion: 1 },
        { status: 'public', botVersion: 2 }
      ])
      expect((await profile()).snapshot).toMatchObject({ differences: [], hiddenRuns: 0, automatic: false })
      // The run history goes on without a gap: the run made before the site and the one made with it are both shown
      expect(await shownDays()).toEqual([26, 27])
    })

    it('takes each of the sites that later runs find, one snapshot for each version, and the history stays whole', async () => {
      await find('first.example')
      await addRun(27, 2)
      await find('second.example')
      await addRun(28, 3)

      expect(await publicSites()).toEqual(['first.example', 'second.example'])
      expect((await snapshots()).filter(({ status }) => status === 'public')).toEqual([
        { status: 'public', botVersion: 3 }
      ])
      expect(await shownDays()).toEqual([27, 28])
    })

    it('updates nothing while a change by hand waits before the automatic one, and the press publishes both', async () => {
      await save({ itemLimit: 7 })
      await find('found.example')
      await addRun(27, 3)

      expect(await publicSites()).toEqual([])
      expect(await snapshots()).toEqual([{ status: 'public', botVersion: 1 }])
      const waiting = await profile()
      expect(waiting.snapshot.differences).toEqual(expect.arrayContaining(['sources']))
      expect(waiting.snapshot.automatic).toBe(false)
      // The run that was made with the change and the site is not shown until the press, as for any change that is not published
      expect(await shownDays()).toEqual([])
      expect(waiting.snapshot.hiddenRuns).toBe(1)

      const pressed = await library.updateSnapshot(ANN, BOT)

      expect(pressed.ok).toBe(true)
      expect(await publicSites()).toEqual(['found.example'])
      expect((await library.publicBot(BOT))?.settings.itemLimit).toBe(7)
      expect(await shownDays()).toEqual([27])
    })

    it('updates nothing while a change by hand waits after the automatic one, and the press publishes both', async () => {
      await find('first.example')
      await save({ itemLimit: 7 })
      await find('second.example')

      // The first site reached the public by itself; the second waits with the change by hand
      expect(await publicSites()).toEqual(['first.example'])
      expect((await snapshots()).find(({ status }) => status === 'public')?.botVersion).toBe(2)

      await library.updateSnapshot(ANN, BOT)

      expect(await publicSites()).toEqual(['first.example', 'second.example'])
      expect((await library.publicBot(BOT))?.settings.itemLimit).toBe(7)
    })

    it('is stopped by a new name, a new description, a source chosen by hand and a change of the settings that the public sees', async () => {
      await save({}, 'A new name')
      await find('a.example')
      expect(await publicSites()).toEqual([])
      await library.updateSnapshot(ANN, BOT)
      expect(await publicSites()).toEqual(['a.example'])

      await library.update(ANN, BOT, { description: 'What it does' })
      await find('b.example')
      expect(await publicSites()).toEqual(['a.example'])
      await library.updateSnapshot(ANN, BOT)
      expect(await publicSites()).toEqual(['a.example', 'b.example'])

      await save({ lookBackHours: 12 })
      await find('c.example')
      expect(await publicSites()).toEqual(['a.example', 'b.example'])
    })

    it('is not stopped by a change that the public does not see: a channel', async () => {
      const [destination] = ownerConfiguration.destinations
      if (destination === undefined) throw new Error('the owner’s configuration has a channel')
      await save({ destinations: [{ ...destination, channel: '@another_channel_9' }] })
      await find('found.example')

      expect(await publicSites()).toEqual(['found.example'])
      expect((await snapshots()).find(({ status }) => status === 'public')?.botVersion).toBe(3)
    })

    it('is stopped by new tags, though the fingerprint of the settings does not hold them (Opus review)', async () => {
      await save({ tags: ['secret-plans'] })
      await find('found.example')

      expect(await publicSites()).toEqual([])
      await library.updateSnapshot(ANN, BOT)
      expect((await library.publicBot(BOT))?.tags).toEqual(['secret-plans'])
    })

    it('is stopped by a channel that is taken away while a text names it, which the snapshot would show once the channel is not masked (Opus review)', async () => {
      const [destination] = ownerConfiguration.destinations
      if (destination === undefined) throw new Error('the owner’s configuration has a channel')
      await save({
        description: 'Posts to @old_channel_name daily',
        destinations: [{ ...destination, channel: '@old_channel_name' }]
      })
      await library.updateSnapshot(ANN, BOT)
      expect(JSON.stringify(await library.publicBot(BOT))).not.toContain('old_channel_name')
      await save({ destinations: [{ ...destination, channel: '@new_channel_name' }] })
      await find('found.example')

      // The text still names the old channel, which only a press may publish
      expect(await publicSites()).toEqual([])
      expect(JSON.stringify(await library.publicBot(BOT))).not.toContain('old_channel_name')
    })

    it('does not bring back an update that an admin rejected, run after run, until its user presses (Opus review)', async () => {
      reviewUpdates = true
      await library.update(ANN, BOT, { autoUpdate: false })
      await find('first.example')
      // The user presses, and the update waits for an admin
      await library.updateSnapshot(ANN, BOT)
      expect((await snapshots()).map(({ status }) => status)).toEqual(['public', 'waiting'])
      // An admin rejects what waits: the snapshot goes and the reason stays
      await database.botSnapshot.deleteMany({ where: { botId: BOT, status: 'waiting' } })
      await database.botProfile.update({ where: { botId: BOT }, data: { updateReason: 'No' } })
      notifier.admins.length = 0

      await library.update(ANN, BOT, { autoUpdate: true })
      await find('second.example')

      expect((await snapshots()).map(({ status }) => status)).toEqual(['public'])
      expect(notifier.admins).toEqual([])
      expect((await profile()).snapshot.rejectedReason).toBe('No')
    })

    it('is stopped by an admin’s change as by the user’s', async () => {
      await bots.saveVersion(ANN, BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, itemLimit: 9 },
        at: tick(),
        author: VERSION_AUTHOR.Admin
      })
      await find('found.example')

      expect(await publicSites()).toEqual([])
    })
  })

  describe('with the checkbox off', () => {
    it('takes the new sources into the bot and leaves its public snapshot as it was, and says that the change is an automatic one', async () => {
      await addRun(26, 1)
      await library.update(ANN, BOT, { autoUpdate: false })

      await find('found.example')
      await addRun(27, 2)

      expect(await publicSites()).toEqual([])
      expect(await snapshots()).toEqual([{ status: 'public', botVersion: 1 }])
      const state = await profile()
      expect(state.autoUpdate).toBe(false)
      expect(state.snapshot).toMatchObject({ differences: ['sources'], automatic: true, hiddenRuns: 1 })
      // The run history shows the runs up to that change, and not the later ones
      expect(await shownDays()).toEqual([26])
    })

    it('is published by the press, which takes the automatic change as it takes the others', async () => {
      await library.update(ANN, BOT, { autoUpdate: false })
      await find('found.example')
      await save({ itemLimit: 7 })

      await library.updateSnapshot(ANN, BOT)

      expect(await publicSites()).toEqual(['found.example'])
      expect((await profile()).snapshot).toMatchObject({ differences: [], automatic: false })
    })

    it('updates the snapshot at once when it is switched on while only automatic changes wait', async () => {
      await addRun(26, 1)
      await library.update(ANN, BOT, { autoUpdate: false })
      await find('found.example')
      await addRun(27, 2)
      expect(await shownDays()).toEqual([26])

      const on = await library.update(ANN, BOT, { autoUpdate: true })

      expect(on.ok && on.value.autoUpdate).toBe(true)
      expect(await publicSites()).toEqual(['found.example'])
      expect(await shownDays()).toEqual([26, 27])
    })

    it('updates nothing when it is switched on while a change by hand waits', async () => {
      await library.update(ANN, BOT, { autoUpdate: false })
      await save({ itemLimit: 7 })
      await find('found.example')

      const on = await library.update(ANN, BOT, { autoUpdate: true })

      expect(on.ok && on.value.autoUpdate).toBe(true)
      expect(await publicSites()).toEqual([])
      expect((await library.publicBot(BOT))?.settings.itemLimit).not.toBe(7)
      expect((await profile()).snapshot.automatic).toBe(false)
    })

    it('is public at once where an admin reads the updates first, and tells nobody: an automatic update needs no review (I-211)', async () => {
      reviewUpdates = true
      await find('found.example')

      const state = await profile()

      expect(state.snapshot.waitingAt).toBeNull()
      expect(state.snapshot.locked).toBe(false)
      expect(state.snapshot.differences).toEqual([])
      expect(await publicSites()).toEqual(['found.example'])
      expect(notifier.admins).toEqual([])
    })
  })

  describe('what the public never reads', () => {
    it('is no source marked private, and no site found on the site of a private feed', async () => {
      const feed = await database.libraryEntry.create({
        data: {
          id: randomUUID(),
          kind: 'feed',
          address: 'https://secret.example/rss',
          name: 'Secret',
          visibility: 'approved',
          createdAt: START,
          updatedAt: START
        }
      })
      await database.libraryUse.create({
        data: { botId: BOT, entryId: feed.id, found: false, private: true, createdAt: START }
      })
      await bots.recordSources(BOT, { author: VERSION_AUTHOR.User, at: tick() })
      await library.updateSnapshot(ANN, BOT)

      await find('news.secret.example')
      await find('marked.example', { private: true })
      await find('hidden.example', { visibility: 'private' })
      await find('open.example')

      expect(await publicSites()).toEqual(['open.example'])
    })
  })

  describe('where an admin reads the updates first (I-211)', () => {
    it('are public at once, one snapshot for each, and nobody is told, the history staying whole', async () => {
      reviewUpdates = true

      await find('first.example')
      await find('second.example')

      expect(await publicSites()).toEqual(['first.example', 'second.example'])
      expect((await snapshots()).map(({ status }) => status)).toEqual(['earlier', 'earlier', 'public'])
      expect(notifier.admins).toEqual([])
    })

    it('stop while an update waits for an admin: what the admin reads is not replaced, and nobody is told', async () => {
      reviewUpdates = true
      await save({ itemLimit: 7 })
      expect((await library.updateSnapshot(ANN, BOT)).ok).toBe(true)
      const waiting = await database.botSnapshot.findFirstOrThrow({ where: { botId: BOT, status: 'waiting' } })
      notifier.admins.length = 0

      await find('first.example')

      const after = await database.botSnapshot.findMany({ where: { botId: BOT }, orderBy: { number: 'asc' } })
      expect(after.map(({ status }) => status)).toEqual(['public', 'waiting'])
      expect(after[1]?.id).toBe(waiting.id)
      expect(notifier.admins).toEqual([])
    })
  })

  describe('at the same moment as a press', () => {
    it('are taken one after the other: one public snapshot of everything, and none left waiting', async () => {
      await library.update(ANN, BOT, { autoUpdate: true })
      await save({ itemLimit: 7 })
      await find('first.example')
      for (let round = 0; round < 3; round += 1) {
        const site = `round-${String(round)}.example`
        await Promise.all([library.updateSnapshot(ANN, BOT), find(site)])
        await library.follow(BOT)
      }

      const rows = await snapshots()
      expect(rows.filter(({ status }) => status === 'public')).toHaveLength(1)
      expect(rows.filter(({ status }) => status === 'waiting')).toHaveLength(0)
      // Every site found before a press is in the snapshot that the press made; the ones after it wait or follow, and a last press takes them all
      await library.updateSnapshot(ANN, BOT)
      expect(await publicSites()).toEqual(['first.example', 'round-0.example', 'round-1.example', 'round-2.example'])
      expect((await library.publicBot(BOT))?.settings.itemLimit).toBe(7)
    })

    it('two automatic updates at once make one snapshot of the newest version', async () => {
      await find('a.example', { follow: false })
      await Promise.all([library.follow(BOT), library.follow(BOT), library.follow(BOT)])

      const rows = await snapshots()
      expect(rows.filter(({ status }) => status === 'public')).toEqual([{ status: 'public', botVersion: 2 }])
      expect(rows).toHaveLength(2)
    })
  })

  describe('at the same moment as a change of the sources (I-207)', () => {
    /** A site that the bot's user keeps private and the public does not see, in the public snapshot. */
    async function hiddenSite(): Promise<string> {
      const entry = await database.libraryEntry.create({
        data: {
          id: randomUUID(),
          kind: 'domain',
          address: 'hidden.example',
          name: 'hidden.example',
          visibility: 'approved',
          createdAt: START,
          updatedAt: START
        }
      })
      await database.libraryUse.create({
        data: { botId: BOT, entryId: entry.id, found: false, private: true, createdAt: START }
      })
      await bots.recordSources(BOT, { author: VERSION_AUTHOR.User, at: tick() })
      await library.updateSnapshot(ANN, BOT)
      expect(await publicSites()).toEqual([])
      return entry.id
    }

    const unmark = (entryId: string) => (): Promise<boolean> =>
      bots.changeSources(BOT, {
        author: VERSION_AUTHOR.User,
        at: tick(),
        uses: { setPrivate: [{ entryId, private: false }] }
      })

    const foundBy = (run: string, entryId: string) => (): Promise<boolean> =>
      bots.changeSources(BOT, {
        author: VERSION_AUTHOR.Service,
        at: tick(),
        uses: { add: [{ entryId, found: { runId: run, keptRuns: 3, topics: [], feedLanguage: null } }] }
      })

    const following = () => (): Promise<void> => library.follow(BOT)

    it.each([
      ['the run’s site, the update, then the mark taken off', 'a'],
      ['the mark taken off, the run’s site, then the update', 'b'],
      ['the run’s site, the mark taken off, then the update', 'c']
    ])('publishes nothing of a mark taken off by hand, in the order %s', async (_order, order) => {
      const hidden = await hiddenSite()
      const site = await database.libraryEntry.create({
        data: {
          id: randomUUID(),
          kind: 'outlet',
          address: 'found.example',
          name: 'found.example',
          visibility: 'approved',
          createdAt: START,
          updatedAt: START
        }
      })
      const run = await quietRun()

      if (order === 'a') await inOrder(database, BOT, foundBy(run, site.id), following(), unmark(hidden))
      else if (order === 'b') await inOrder(database, BOT, unmark(hidden), foundBy(run, site.id), following())
      else await inOrder(database, BOT, foundBy(run, site.id), unmark(hidden), following())

      // The order that the three took at the row is read from what they wrote, and not taken from the order they were started in: the database lets the
      // first of them take the row first, but two that wait behind one that changes it take it in the order that the machine runs them (I-250). Whatever the
      // order was, the site that a run found is public when the update came after it and before the user's change, and waits with that change otherwise; the
      // one the user unmarked never reaches the public until the press
      const versions = await database.botVersion.findMany({ where: { botId: BOT }, orderBy: { version: 'asc' } })
      expect(versions.map(({ author }) => author).slice(0, 2)).toEqual(['user', 'user'])
      const found = versions.find(({ author }) => author === 'service')?.version ?? 0
      const marked = versions.filter(({ author }) => author === 'user').at(-1)?.version ?? 0
      expect(found).toBeGreaterThan(2)
      expect(marked).toBeGreaterThan(2)
      const shown = (await snapshots()).find(({ status }) => status === 'public')?.botVersion
      const followed = found < marked && shown === found
      expect(followed || shown === 2).toBe(true)
      expect(await publicSites()).toEqual(followed ? ['found.example'] : [])
      expect(await publicSites()).not.toContain('hidden.example')

      await library.updateSnapshot(ANN, BOT)

      expect(await publicSites()).toEqual(['found.example', 'hidden.example'])
    })
  })

  describe('for a bot that is taken out, blocked or not public', () => {
    it('a bot that is not in the library has no snapshot made of it', async () => {
      await library.update(ANN, BOT, { published: false })

      await find('found.example')

      expect(await snapshots()).toEqual([])
    })

    it('a bot taken out and put in again follows from its new snapshot, and a bot blocked by an admin does not follow', async () => {
      await database.botProfile.update({ where: { botId: BOT }, data: { blockedAt: now, blockedReason: 'No' } })

      await find('found.example')

      expect(await snapshots()).toEqual([{ status: 'public', botVersion: 1 }])
      await database.botProfile.update({ where: { botId: BOT }, data: { blockedAt: null, blockedReason: null } })
      await library.follow(BOT)
      expect(await publicSites()).toEqual(['found.example'])
    })

    it('a user who may not publish, or whose account is not active, is not followed', async () => {
      await database.user.update({ where: { id: ANN }, data: { mayPublish: false } })

      await find('found.example')

      expect(await snapshots()).toEqual([{ status: 'public', botVersion: 1 }])
    })

    it('a bot that was deleted, and an id that is none, are left alone', async () => {
      await database.bot.update({ where: { id: BOT }, data: { deletedAt: now } })

      await expect(library.follow(BOT)).resolves.toBeUndefined()
      await expect(library.follow('not-an-id')).resolves.toBeUndefined()
      await expect(library.follow('00000000-0000-4000-8000-0000000000ff')).resolves.toBeUndefined()
    })

    it('a bot whose first publishing waits for an admin has no public snapshot to follow', async () => {
      await database.botSnapshot.deleteMany({ where: { botId: BOT } })
      await seedWaiting()

      await find('found.example')

      expect((await snapshots()).map(({ status }) => status)).toEqual(['waiting'])
    })
  })

  describe('the approval of an entry, which changes the name that is shown', () => {
    it('makes no version and neither stops an automatic update nor counts as a change by hand', async () => {
      const entry = await find('found.example')
      await database.libraryEntry.update({ where: { id: entry }, data: { name: 'Approved name' } })
      const versionsBefore = await database.botVersion.count({ where: { botId: BOT } })

      // The name shown differs from the snapshot's, with no new version and no act of the user
      const state = await profile()
      expect(state.snapshot.differences).toEqual(['sources'])
      expect(state.snapshot.automatic).toBe(true)
      expect(await database.botVersion.count({ where: { botId: BOT } })).toBe(versionsBefore)

      await find('next.example')

      expect(await publicSites()).toEqual(['found.example', 'next.example'])
      expect((await profile()).snapshot.differences).toEqual([])
    })
  })

  describe('a run that is erased, which takes the sites it found away', () => {
    it('makes an automatic version, and the snapshot that follows the bot loses them too', async () => {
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
      await find('found.example', { run })
      await find('kept.example')
      expect(await publicSites()).toEqual(['found.example', 'kept.example'])

      const erased = await new PrismaRunEraser(database).erase(run, Number.POSITIVE_INFINITY)
      await library.follow(BOT)

      expect('erased' in erased).toBe(true)
      const newest = await database.botVersion.findFirstOrThrow({ where: { botId: BOT }, orderBy: { version: 'desc' } })
      expect(newest).toMatchObject({ author: 'service', version: 4 })
      expect(await publicSites()).toEqual(['kept.example'])
      expect((await snapshots()).find(({ status }) => status === 'public')?.botVersion).toBe(4)
    })

    it('stays with a change by hand that waits, for the press', async () => {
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
      await find('found.example', { run })
      await save({ itemLimit: 7 })

      await new PrismaRunEraser(database).erase(run, Number.POSITIVE_INFINITY)
      await library.follow(BOT)

      expect(await publicSites()).toEqual(['found.example'])
      await library.updateSnapshot(ANN, BOT)
      expect(await publicSites()).toEqual([])
    })
  })

  describe('a bot that was never in the library', () => {
    it('never makes a profile of a bot that had none', async () => {
      await database.botSnapshot.deleteMany({ where: { botId: BOT } })
      await database.botProfile.delete({ where: { botId: BOT } })
      const store = new PrismaBotsLibraryStore(database)
      const follower = new AutomaticUpdate(store, new PublicSources(new PrismaLibraryRepository(database)), {
        now: () => now
      })

      await follower.follow(BOT)

      expect(await database.botProfile.count({ where: { botId: BOT } })).toBe(0)
    })
  })

  /** The first publishing of a bot that waits for an admin: a snapshot that waits and none that is public. */
  async function seedWaiting(): Promise<void> {
    const last = await database.botSnapshot.aggregate({ where: { botId: BOT }, _max: { number: true } })
    await database.botSnapshot.create({
      data: {
        id: randomUUID(),
        botId: BOT,
        status: 'waiting',
        number: (last._max.number ?? 0) + 1,
        madeAt: now,
        botVersion: version,
        fingerprint: 'x',
        name: 'News',
        tags: [],
        tagKeys: [],
        language: 'en',
        description: '',
        settings: {},
        sources: []
      }
    })
  }
})
