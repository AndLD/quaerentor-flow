import { randomUUID } from 'node:crypto'
import { ADMIN_BOTS_LIBRARY_SHOW, type AdminBotsLibraryShow, VERSION_AUTHOR } from '@quaerentor/contracts'
import { NOTIFICATION_KIND, RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import { BotsLibrary } from '../../src/bots-library/application/bots-library.js'
import { LandingLists } from '../../src/bots-library/application/landing-lists.js'
import { LibraryAdmin } from '../../src/bots-library/application/library-admin.js'
import type { Holding } from '../../src/bots-library/application/review-rules.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaLandingListsStore } from '../../src/bots-library/infrastructure/prisma-landing-lists-store.js'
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

// A bot that an admin promoted or put on the landing page, changed by its user (I-208), over the stores: the mark and the notice for a bot that was never
// reviewed and for an approved one, for the press, a bot taken out and published again, and for an update that waits for a review; what an automatic update
// (I-203) does not do; one notice for several updates and a new one after "I looked again"; a bot with no place; the filter and the figures.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const START = new Date('2026-12-26T10:00:00Z')

describe('a bot with a place that its user changes', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository
  let library: BotsLibrary
  let admin: LibraryAdmin
  let landing: LandingLists
  let notifier: RecordingNotifier
  let now: Date
  let reviewUpdates = false

  const review = {
    holdingFor: (): Promise<Holding> => Promise.resolve({ review: false, reviewUpdates, basis: 'unpaid', rule: null })
  }

  /** The time passes, so that each act is at a moment of its own. */
  const tick = (): Date => {
    now = new Date(now.getTime() + 60_000)
    return now
  }

  /** The admin's list as it reads the bot. */
  const read = (show: AdminBotsLibraryShow = ADMIN_BOTS_LIBRARY_SHOW.Listed): ReturnType<LibraryAdmin['search']> =>
    admin.search({ show })
  const marked = async (): Promise<boolean> => {
    const page = await admin.search({ search: BOT })
    return page.bots[0]?.review.changedSinceApproval ?? false
  }
  const looked = async (): ReturnType<LibraryAdmin['approve']> => {
    const [found] = (await admin.search({ search: BOT })).bots
    return admin.approve(BOT, {
      snapshotId: found?.snapshotId ?? null,
      decidedAt: found?.review.decidedAt ? new Date(found.review.decidedAt) : null
    })
  }
  const changes = (): number => notifier.admins.filter(({ kind }) => kind === NOTIFICATION_KIND.PlacedBotChanged).length

  /** A change that the public sees, by its user, and the press that publishes it. */
  async function change(description: string): Promise<void> {
    tick()
    await library.update(ANN, BOT, { description })
    tick()
    const pressed = await library.updateSnapshot(ANN, BOT)
    if (!pressed.ok) throw new Error(`not pressed: ${JSON.stringify(pressed.error)}`)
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

  const publicSites = async (): Promise<string[]> =>
    ((await library.publicBot(BOT))?.settings.sources ?? []).map(({ address }) => address).sort()

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_placed_change')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
    notifier = new RecordingNotifier()
    const counts = new PrismaLibraryCounts(database)
    const images = { available: true, discardUnused: () => Promise.resolve() }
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
    landing = new LandingLists(new PrismaLandingListsStore(database), admin, clock, NO_LOG)
  })

  beforeEach(async () => {
    now = START
    reviewUpdates = false
    notifier.admins.length = 0
    notifier.told.length = 0
    await database.delivery.deleteMany()
    await database.run.deleteMany()
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botProfile.deleteMany()
    await database.botLandingList.deleteMany()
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
    notifier.admins.length = 0
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe.each([
    ['promoted', (): ReturnType<LibraryAdmin['promote']> => admin.promote(BOT, 1), ADMIN_BOTS_LIBRARY_SHOW.Promoted],
    [
      'on the landing page',
      async (): Promise<unknown> => {
        const list = (await landing.state()).lists.find(({ language }) => language === 'uk')
        return landing.save('uk', { version: list?.version ?? 0, bots: [BOT] })
      },
      ADMIN_BOTS_LIBRARY_SHOW.Landing
    ]
  ] as const)('a bot that was never reviewed and is %s', (_place, give, shown) => {
    it('is marked and told to the admins when its user updates it, once for several updates, and again after "I looked again"', async () => {
      await give()
      expect(await marked()).toBe(false)
      expect(changes()).toBe(0)

      await change('The first change')

      expect(await marked()).toBe(true)
      expect(notifier.admins).toEqual([
        expect.objectContaining({
          kind: NOTIFICATION_KIND.PlacedBotChanged,
          params: { botId: BOT, botName: 'News' }
        })
      ])
      // The filter and the figures count it, and the card says which act the admin has
      const page = await read(ADMIN_BOTS_LIBRARY_SHOW.Changed)
      expect(page.bots.map(({ botId }) => botId)).toEqual([BOT])
      expect(page.statistics.changed).toBe(1)
      expect((await read(shown)).bots.map(({ botId }) => botId)).toEqual([BOT])

      // More updates before an admin has looked tell nobody again, and the mark stays
      await change('The second change')
      await change('The third change')
      expect(changes()).toBe(1)
      expect(await marked()).toBe(true)

      // "I looked again" clears the mark, tells the author nothing, and the next change is told anew
      const decided = await looked()
      expect(decided).toMatchObject({ ok: true, value: { changed: true, looked: true } })
      // The only notice that the author got is the one of the place itself (I-200)
      expect(notifier.told.map(({ kind }) => kind)).toEqual([expect.stringMatching(/^bot\.library_/)])
      expect(await marked()).toBe(false)
      expect((await read(ADMIN_BOTS_LIBRARY_SHOW.Changed)).statistics.changed).toBe(0)
      await change('The fourth change')
      expect(await marked()).toBe(true)
      expect(changes()).toBe(2)
    })

    it('stays marked when an admin gives it another place without reading the change', async () => {
      await give()
      await change('A change')
      tick()
      await admin.promote(BOT, 2)
      // A bot that is on the landing page is moved, and no one has read the change
      const list = (await landing.state()).lists.find(({ language }) => language === 'uk')
      await landing.save('uk', { version: list?.version ?? 0, bots: [BOT] })

      expect(await marked()).toBe(true)
      expect(changes()).toBe(1)
    })

    it('is not marked by a change that was published before it had its place', async () => {
      await change('Before the place')
      await give()

      expect(await marked()).toBe(false)
      expect(changes()).toBe(0)
    })

    it('is marked and told when it is taken out and published again, and keeps its place', async () => {
      await give()
      tick()
      expect((await library.update(ANN, BOT, { published: false })).ok).toBe(true)
      expect(await marked()).toBe(false)
      tick()
      expect((await library.update(ANN, BOT, { published: true })).ok).toBe(true)

      expect(await marked()).toBe(true)
      expect(changes()).toBe(1)
      expect((await read(shown)).bots.map(({ botId }) => botId)).toEqual([BOT])
    })

    it('is neither marked nor told when the sites that its runs find change what everyone sees', async () => {
      await give()
      await find('first.example')
      await find('second.example')

      expect(await publicSites()).toEqual(['first.example', 'second.example'])
      expect(await marked()).toBe(false)
      expect(notifier.admins).toEqual([])
    })

    it('stays marked by a change by hand, and an automatic update after it tells no one more', async () => {
      await give()
      await change('By hand')
      await find('found.example')

      expect(await publicSites()).toEqual(['found.example'])
      expect(await marked()).toBe(true)
      expect(changes()).toBe(1)
    })

    it('is looked at again, and then followed by the sites that its runs find with no mark', async () => {
      await give()
      await change('By hand')
      await looked()
      await find('found.example')

      expect(await publicSites()).toEqual(['found.example'])
      expect(await marked()).toBe(false)
      expect(changes()).toBe(1)
    })

    it('tells nobody while the update waits for a review, and the approval is a look', async () => {
      await give()
      reviewUpdates = true
      await change('Waits')

      expect(await marked()).toBe(false)
      expect(notifier.admins.map(({ kind }) => kind)).toEqual([NOTIFICATION_KIND.BotAwaitsLibraryReview])

      expect(await looked()).toMatchObject({ ok: true })
      expect(await marked()).toBe(false)
      expect(changes()).toBe(0)
    })
  })

  describe('a bot with no place', () => {
    it('is not marked and nobody is told when its user updates it', async () => {
      await change('A change')

      expect(await marked()).toBe(false)
      expect((await read(ADMIN_BOTS_LIBRARY_SHOW.Changed)).bots).toEqual([])
      expect(notifier.admins).toEqual([])
    })

    it('is no longer marked once its place is taken away', async () => {
      await admin.promote(BOT, 1)
      await change('A change')
      expect(await marked()).toBe(true)

      await admin.promote(BOT, null)

      expect(await marked()).toBe(false)
      expect((await read(ADMIN_BOTS_LIBRARY_SHOW.Changed)).statistics.changed).toBe(0)
    })
  })

  describe('an approved bot', () => {
    const approveOnce = async (): Promise<void> => {
      await database.botProfile.update({
        where: { botId: BOT },
        data: { review: 'approved', reviewedAt: tick(), lookedAt: now }
      })
    }

    it('keeps its mark, and is told to the admins when it also has a place', async () => {
      await approveOnce()
      await admin.promote(BOT, 1)
      await change('By hand')

      expect(await marked()).toBe(true)
      expect(changes()).toBe(1)
    })

    it('is not marked by an automatic update, and is by a change by hand even with no place', async () => {
      await approveOnce()
      await find('found.example')
      expect(await marked()).toBe(false)

      await change('By hand')
      expect(await marked()).toBe(true)
      // No place: it was marked as before, and nobody is told
      expect(changes()).toBe(0)
      expect((await read(ADMIN_BOTS_LIBRARY_SHOW.Changed)).statistics.changed).toBe(1)
    })
  })
})
