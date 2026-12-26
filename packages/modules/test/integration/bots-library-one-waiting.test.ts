import { randomUUID } from 'node:crypto'
import { ADMIN_BOTS_LIBRARY_SHOW, BOT_REVIEW_STATE, VERSION_AUTHOR } from '@quaerentor/contracts'
import { NOTIFICATION_KIND, RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import { BotsLibrary, PROFILE_FAILURE } from '../../src/bots-library/application/bots-library.js'
import { LIBRARY_ADMIN_REFUSAL, LibraryAdmin } from '../../src/bots-library/application/library-admin.js'
import type { Holding } from '../../src/bots-library/application/review-rules.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaLibraryAdminStore } from '../../src/bots-library/infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from '../../src/bots-library/infrastructure/prisma-library-runs.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PublicSources } from '../../src/library/application/public-sources.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const NO_LOG = { warn: () => undefined }

// One update of a bot waits for an admin at a time (I-211), over the stores: the lock of the button for an update and for a first publishing, the taking
// back of an update (what it deletes and what it leaves), what follows an approval at once, an automatic update with the review on, and the pairs at the same
// moment: a press with a decision, with a taking back and with another press, a taking back with a decision, and the runs that find a site meanwhile.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const START = new Date('2026-12-26T10:00:00Z')

describe('one update of a bot waits for a review at a time', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository
  let library: BotsLibrary
  let admin: LibraryAdmin
  let notifier: RecordingNotifier
  let now: Date
  let reviewFirst = false
  let reviewUpdates = true
  const discarded: (readonly string[])[] = []

  const review = {
    holdingFor: (): Promise<Holding> =>
      Promise.resolve({ review: reviewFirst, reviewUpdates, basis: 'unpaid', rule: null })
  }

  /** The time passes, so that each act is at a moment of its own. */
  const tick = (): Date => {
    now = new Date(now.getTime() + 60_000)
    return now
  }

  const profile = async (): Promise<
    NonNullable<Awaited<ReturnType<BotsLibrary['profileOf']>> & { ok: true }>['value']
  > => {
    const read = await library.profileOf(ANN, BOT)
    if (!read.ok) throw new Error('no profile')
    return read.value
  }
  const snapshots = (): Promise<{ id: string; status: string; botVersion: number }[]> =>
    database.botSnapshot.findMany({
      where: { botId: BOT },
      orderBy: { number: 'asc' },
      select: { id: true, status: true, botVersion: true }
    })
  const statuses = async (): Promise<string[]> => (await snapshots()).map(({ status }) => status)
  const publicSites = async (): Promise<string[]> =>
    ((await library.publicBot(BOT))?.settings.sources ?? []).map(({ address }) => address).sort()
  const publicDescription = async (): Promise<string | undefined> => (await library.publicBot(BOT))?.description
  const marked = async (): Promise<boolean> =>
    (await admin.search({ search: BOT })).bots[0]?.review.changedSinceApproval ?? false
  const changes = (): number => notifier.admins.filter(({ kind }) => kind === NOTIFICATION_KIND.PlacedBotChanged).length
  const waitNotices = (): number =>
    notifier.admins.filter(({ kind }) => kind === NOTIFICATION_KIND.BotAwaitsLibraryReview).length

  /** What an admin reads on the page of the bot. */
  const readNow = async (): Promise<{ snapshotId: string | null; decidedAt: Date | null }> => {
    const [found] = (await admin.search({ search: BOT })).bots
    return {
      snapshotId: found?.snapshotId ?? null,
      decidedAt: found?.review.decidedAt ? new Date(found.review.decidedAt) : null
    }
  }
  const approve = async (): ReturnType<LibraryAdmin['approve']> => admin.approve(BOT, await readNow())
  const waitingList = async (): Promise<string[]> =>
    (await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Waiting })).bots.map(({ botId }) => botId)

  /** A change of what the public sees, by hand, and the press that makes it a snapshot. */
  async function press(description: string): Promise<Awaited<ReturnType<BotsLibrary['updateSnapshot']>>> {
    tick()
    await library.update(ANN, BOT, { description })
    tick()
    return library.updateSnapshot(ANN, BOT)
  }

  /** A site that a run found, which the service records and the bot follows (I-203). */
  async function find(address: string): Promise<void> {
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
    const entry = await database.libraryEntry.create({
      data: {
        id: randomUUID(),
        kind: 'domain',
        address,
        name: address,
        visibility: 'approved',
        createdAt: START,
        updatedAt: START
      }
    })
    await database.libraryUse.create({
      data: { botId: BOT, entryId: entry.id, found: true, foundByRun: run, private: false, createdAt: START }
    })
    await bots.recordSources(BOT, { author: VERSION_AUTHOR.Service, at: tick() })
    await library.follow(BOT)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_one_waiting')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
    notifier = new RecordingNotifier()
    const counts = new PrismaLibraryCounts(database)
    const images = {
      available: true,
      discardUnused: (keys: readonly string[]): Promise<void> => {
        discarded.push(keys)
        return Promise.resolve()
      }
    }
    const clock = { now: () => now }
    library = new BotsLibrary(
      new PrismaBotsLibraryStore(database),
      counts,
      new PublicSources(new PrismaLibraryRepository(database)),
      clock,
      images,
      new PrismaLibraryRuns(database),
      review,
      notifier
    )
    admin = new LibraryAdmin(new PrismaLibraryAdminStore(database), counts, notifier, clock, library, images, NO_LOG)
  })

  beforeEach(async () => {
    now = START
    reviewFirst = false
    reviewUpdates = true
    discarded.length = 0
    notifier.admins.length = 0
    notifier.told.length = 0
    await database.botLike.deleteMany()
    await database.delivery.deleteMany()
    await database.run.deleteMany()
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, START)
    await createUser(database, BOB, START)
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
    notifier.admins.length = 0
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('an update that waits', () => {
    it('locks the button: a second press is refused, whatever it would have said, and the update that waits is the first', async () => {
      expect(await press('First words')).toMatchObject({ ok: true, value: { snapshot: { locked: true } } })
      const [, waiting] = await snapshots()

      tick()
      await library.update(ANN, BOT, { description: 'Second words' })
      expect(await library.updateSnapshot(ANN, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.UpdateWaits })

      expect((await snapshots())[1]?.id).toBe(waiting?.id)
      expect(await statuses()).toEqual(['public', 'waiting'])
      expect(waitNotices()).toBe(1)
      // The user goes on changing the bot: the change stays in the bot, and is told as not published yet
      expect(await profile()).toMatchObject({ snapshot: { locked: true, differences: ['description'] } })
      expect(await publicDescription()).toBe('')
    })

    it('is free again after an approval, which publishes it, and after a rejection, whose reason stays until the next press', async () => {
      await press('Approved words')
      expect((await approve()).ok).toBe(true)
      expect(await publicDescription()).toBe('Approved words')
      expect(await profile()).toMatchObject({ snapshot: { locked: false, waitingAt: null } })
      expect((await press('Rejected words')).ok).toBe(true)

      expect(await admin.reject(BOT, 'Not about news', await readNow())).toMatchObject({ ok: true })

      expect(await profile()).toMatchObject({ snapshot: { locked: false, rejectedReason: 'Not about news' } })
      expect(await publicDescription()).toBe('Approved words')
      tick()
      expect(await library.updateSnapshot(ANN, BOT)).toMatchObject({
        ok: true,
        value: { snapshot: { locked: true, rejectedReason: null } }
      })
    })

    it('is not stopped for a bot with no review of the updates: the press publishes at once and nothing waits', async () => {
      reviewUpdates = false

      expect(await press('At once')).toMatchObject({ ok: true, value: { snapshot: { locked: false } } })
      expect(await press('At once again')).toMatchObject({ ok: true })

      expect(await publicDescription()).toBe('At once again')
    })
  })

  describe('a first publishing that waits', () => {
    beforeEach(async () => {
      await library.update(ANN, BOT, { published: false })
      reviewFirst = true
      tick()
      expect((await library.update(ANN, BOT, { published: true })).ok).toBe(true)
    })

    it('is locked: it cannot be asked for again, and taking the request back takes the bot out of the library', async () => {
      expect(await profile()).toMatchObject({ review: BOT_REVIEW_STATE.Waiting, snapshot: { locked: true } })

      expect(await library.updateSnapshot(ANN, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.UpdateWaits })
      expect(await library.takeBackUpdate(ANN, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NoUpdateWaits })
      expect(await statuses()).toEqual(['waiting'])

      expect(await library.update(ANN, BOT, { published: false })).toMatchObject({ ok: true })
      expect(await snapshots()).toEqual([])
    })

    it('is asked for again after an admin rejected it, which replaces the snapshot that the admin read', async () => {
      await admin.reject(BOT, 'No', await readNow())
      expect(await profile()).toMatchObject({ review: BOT_REVIEW_STATE.Rejected, snapshot: { locked: false } })

      tick()
      expect(await library.update(ANN, BOT, { published: true })).toMatchObject({
        ok: true,
        value: { review: BOT_REVIEW_STATE.Waiting, snapshot: { locked: true } }
      })
      expect(await statuses()).toEqual(['waiting'])
    })
  })

  describe('taking back the update', () => {
    beforeEach(async () => {
      // A bot that is public, liked, with a run in its history, and with a place, whose second update waits
      await database.botLike.create({ data: { botId: BOT, userId: BOB, createdAt: START } })
      await admin.promote(BOT, 1)
      await press('First words')
      await approve()
      await press('Waiting words')
      notifier.admins.length = 0
      notifier.told.length = 0
    })

    it('deletes the snapshot that waits and nothing else, and the button is free and the bot leaves the admins’ list', async () => {
      expect(await waitingList()).toEqual([BOT])
      const [, , waiting] = await snapshots()
      const before = await database.botProfile.findUniqueOrThrow({ where: { botId: BOT } })

      const taken = await library.takeBackUpdate(ANN, BOT)

      expect(taken).toMatchObject({
        ok: true,
        value: {
          published: true,
          public: true,
          snapshot: { locked: false, waitingAt: null, differences: ['description'] }
        }
      })
      expect(waiting).toBeDefined()
      expect((await snapshots()).map(({ status }) => status)).toEqual(['earlier', 'public'])
      expect(await publicDescription()).toBe('First words')
      expect(await waitingList()).toEqual([])
      // The likes, the place, the profile and the changes in the bot stay
      expect(await database.botLike.count({ where: { botId: BOT } })).toBe(1)
      const after = await database.botProfile.findUniqueOrThrow({ where: { botId: BOT } })
      expect(after).toMatchObject({
        published: true,
        review: before.review,
        promotedOrder: 1,
        description: 'Waiting words',
        updateReason: null
      })
      // Nobody is told: not the admins, not the user
      expect(notifier.admins).toEqual([])
      expect(notifier.told).toEqual([])
      tick()
      expect(await library.updateSnapshot(ANN, BOT)).toMatchObject({ ok: true, value: { snapshot: { locked: true } } })
    })

    it('refuses an admin who has the update open as stale, and approves nothing on what was read', async () => {
      const read = await readNow()
      await library.takeBackUpdate(ANN, BOT)

      expect(await admin.approve(BOT, read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })
      expect(await admin.reject(BOT, 'No', read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })

      expect(await publicDescription()).toBe('First words')
      expect(notifier.told).toEqual([])
    })

    it('keeps the history and the reason of the last rejection, and says nothing is taken back when nothing waits', async () => {
      await library.takeBackUpdate(ANN, BOT)

      expect(await library.takeBackUpdate(ANN, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NoUpdateWaits })
      expect(await library.takeBackUpdate(BOB, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NotFound })
      expect(await library.takeBackUpdate(ANN, 'not-an-id')).toEqual({ ok: false, error: PROFILE_FAILURE.NotFound })
      expect(await library.takeBackUpdate(ANN, '00000000-0000-4000-8000-0000000000ff')).toEqual({
        ok: false,
        error: PROFILE_FAILURE.NotFound
      })
    })

    it('is refused for a bot that is not in the library and for one whose update is public', async () => {
      await library.takeBackUpdate(ANN, BOT)
      expect(await library.takeBackUpdate(ANN, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NoUpdateWaits })

      await library.update(ANN, BOT, { published: false })

      expect(await library.takeBackUpdate(ANN, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NoUpdateWaits })
    })

    it('lets the files of the pictures that only the update showed go', async () => {
      await database.botSnapshot.updateMany({
        where: { botId: BOT, status: 'waiting' },
        data: { imageKey: 'only-the-update-shows-it' }
      })

      await library.takeBackUpdate(ANN, BOT)

      expect(discarded.flat()).toContain('only-the-update-shows-it')
    })
  })

  describe('the sites that the runs find', () => {
    it('are public at once where an admin reads the updates, and a bot with a place is neither marked nor told', async () => {
      await admin.promote(BOT, 1)

      await find('first.example')
      await find('second.example')

      expect(await publicSites()).toEqual(['first.example', 'second.example'])
      expect(await profile()).toMatchObject({ snapshot: { locked: false, waitingAt: null } })
      expect(await marked()).toBe(false)
      expect(changes()).toBe(0)
      expect(notifier.admins).toEqual([])
    })

    it('wait while an update waits, and follow the approval at once, with no mark and no notice', async () => {
      await admin.promote(BOT, 1)
      await press('By hand')
      const [, waiting] = await snapshots()
      notifier.admins.length = 0

      await find('meanwhile.example')

      expect((await snapshots())[1]?.id).toBe(waiting?.id)
      expect(await publicSites()).toEqual([])
      expect(waitNotices()).toBe(0)

      expect((await approve()).ok).toBe(true)

      // The approval publishes what the admin read, and the site found meanwhile follows at once
      expect(await publicDescription()).toBe('By hand')
      expect(await publicSites()).toEqual(['meanwhile.example'])
      expect(await statuses()).toEqual(['earlier', 'earlier', 'public'])
      expect(await profile()).toMatchObject({ snapshot: { differences: [], locked: false } })
      expect(await marked()).toBe(false)
      expect(changes()).toBe(0)
      expect(notifier.admins).toEqual([])
    })

    it('do not follow the approval when a change by hand came while the update waited, which waits for the press', async () => {
      await press('By hand')
      await find('meanwhile.example')
      tick()
      await library.update(ANN, BOT, { description: 'Newer words' })

      expect((await approve()).ok).toBe(true)

      expect(await publicDescription()).toBe('By hand')
      expect(await publicSites()).toEqual([])
      expect(await statuses()).toEqual(['earlier', 'public'])
      expect((await profile()).snapshot.differences.sort()).toEqual(['description', 'sources'])
    })

    it('do not follow the approval of a first publishing: only what the admin read is public, and the sites found meanwhile wait', async () => {
      await library.update(ANN, BOT, { published: false })
      reviewFirst = true
      tick()
      expect((await library.update(ANN, BOT, { published: true })).ok).toBe(true)
      await find('meanwhile.example')

      expect((await approve()).ok).toBe(true)

      expect(await publicSites()).toEqual([])
      expect(await statuses()).toEqual(['public'])
      expect((await profile()).snapshot.differences).toEqual(['sources'])
    })

    it('do not follow an approval of a bot whose user switched the checkbox off', async () => {
      await library.update(ANN, BOT, { autoUpdate: false })
      await press('By hand')
      await find('meanwhile.example')

      expect((await approve()).ok).toBe(true)

      expect(await publicSites()).toEqual([])
      expect((await profile()).snapshot.differences).toEqual(['sources'])
    })

    it('follow the taking back at no moment: the update is gone and the next run follows the bot as it is', async () => {
      await press('By hand')
      await find('meanwhile.example')
      await library.takeBackUpdate(ANN, BOT)

      // A change by hand stays in the bot, so the sites found wait with it for the press
      expect(await publicSites()).toEqual([])
      await find('after.example')
      expect(await publicSites()).toEqual([])
      expect(await statuses()).toEqual(['public'])
    })
  })

  describe('at the same moment', () => {
    const waiting = async (): Promise<number> => (await statuses()).filter((status) => status === 'waiting').length

    it('two presses make one snapshot that waits, and the other is refused', async () => {
      await library.update(ANN, BOT, { description: 'Words' })

      const both = await Promise.all([library.updateSnapshot(ANN, BOT), library.updateSnapshot(ANN, BOT)])

      expect(both.filter(({ ok }) => ok)).toHaveLength(1)
      expect(both.filter((answer) => !answer.ok)).toEqual([{ ok: false, error: PROFILE_FAILURE.UpdateWaits }])
      expect(await waiting()).toBe(1)
      expect(waitNotices()).toBe(1)
    })

    it('a press and a taking back are one after the other: the press is refused, or it waits once the other is gone', async () => {
      await press('First words')
      tick()
      await library.update(ANN, BOT, { description: 'Second words' })

      const [pressed, taken] = await Promise.all([library.updateSnapshot(ANN, BOT), library.takeBackUpdate(ANN, BOT)])

      expect(taken.ok).toBe(true)
      // The press found the first update waiting and was refused, or came after the taking back and made the second: never two that wait
      expect(pressed.ok ? 'pressed' : pressed.error).toBe(pressed.ok ? 'pressed' : PROFILE_FAILURE.UpdateWaits)
      expect(await waiting()).toBe(pressed.ok ? 1 : 0)
    })

    it('a press and an approval are one after the other: an approval of the one read, then a press that waits, or a refused press', async () => {
      await press('First words')
      tick()
      await library.update(ANN, BOT, { description: 'Second words' })
      const read = await readNow()

      const [pressed, approved] = await Promise.all([library.updateSnapshot(ANN, BOT), admin.approve(BOT, read)])

      expect(approved).toMatchObject({ ok: true })
      expect(await waiting()).toBe(pressed.ok ? 1 : 0)
      expect(await publicDescription()).toBe('First words')
      if (!pressed.ok) expect(pressed.error).toBe(PROFILE_FAILURE.UpdateWaits)
    })

    it('a taking back and an approval are one after the other: one of them is stale or not waiting, and what is public is one snapshot', async () => {
      await press('First words')
      const read = await readNow()

      const [taken, approved] = await Promise.all([library.takeBackUpdate(ANN, BOT), admin.approve(BOT, read)])

      expect(taken.ok !== approved.ok).toBe(true)
      expect(await waiting()).toBe(0)
      expect(await publicDescription()).toBe(taken.ok ? '' : 'First words')
      if (!taken.ok) expect(taken.error).toBe(PROFILE_FAILURE.NoUpdateWaits)
      if (!approved.ok) expect(approved.error).toBe(LIBRARY_ADMIN_REFUSAL.Stale)
    })

    it('a run that finds a site and a press leave one public snapshot, or one that waits with the site in it', async () => {
      await library.update(ANN, BOT, { description: 'Words' })

      await Promise.all([find('found.example'), library.updateSnapshot(ANN, BOT)])

      expect(await waiting()).toBeLessThanOrEqual(1)
      if ((await waiting()) === 0) expect(await publicSites()).toEqual(['found.example'])
    })
  })
})
