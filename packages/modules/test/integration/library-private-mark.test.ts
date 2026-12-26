import { randomUUID } from 'node:crypto'
import { LIBRARY_KIND, LIBRARY_VISIBILITY, type LibraryVisibility, VERSION_AUTHOR } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots, type StoredBot } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import type { EntryWrite } from '../../src/library/application/entry-write.js'
import { LibraryAdmin } from '../../src/library/application/library-admin.js'
import { Library } from '../../src/library/application/library.js'
import { LibraryReview } from '../../src/library/application/library-review.js'
import type { EntryChange } from '../../src/library/application/library-review-store.js'
import { PrismaLibraryAdminStore } from '../../src/library/infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { PrismaLibraryReviewStore } from '../../src/library/infrastructure/prisma-library-review-store.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { createTestDatabase } from './support/test-database.js'

// An admin's decision on an entry of the library, its switch of an outlet and its edit never undo the mark "private" that the entry's user sets at the
// same moment (I-213): each is written only when the entry is still as the admin read it, and the user is told only of a write that was made.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-26T10:00:00Z')
const later = new Date('2026-12-26T11:00:00Z')

describe('the admin’s writes on the library and the mark "private", at the same moment', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: Bots
  let notifier: RecordingNotifier
  /** What happens between the admin's reading of an entry and its write. */
  let meanwhile: ((id: string) => Promise<void>) | undefined
  /** Whether a mark that is not committed yet holds the entry's row while the admin writes. */
  let markHeld = false
  let review: LibraryReview
  let admin: LibraryAdmin

  /** The review's store, which lets something happen between the admin's reading and its write. */
  class Racing extends PrismaLibraryReviewStore {
    override async setVisibility(
      id: string,
      from: LibraryVisibility,
      to: LibraryVisibility,
      when: Date
    ): Promise<EntryWrite> {
      await meanwhile?.(id)
      if (!markHeld) return super.setVisibility(id, from, to, when)
      const release = await holdingMark(id)
      const writing = super.setVisibility(id, from, to, when)
      await waitingForLock()
      await release()
      return writing
    }

    override async change(id: string, change: EntryChange, when: Date): Promise<'changed' | 'taken' | 'gone'> {
      await meanwhile?.(id)
      return super.change(id, change, when)
    }
  }

  class RacingOutlets extends PrismaLibraryAdminStore {
    override async setVisibility(
      id: string,
      from: LibraryVisibility,
      to: LibraryVisibility,
      when: Date
    ): Promise<EntryWrite> {
      await meanwhile?.(id)
      return super.setVisibility(id, from, to, when)
    }
  }

  const entry = async (
    kind: string,
    address: string,
    visibility: string = LIBRARY_VISIBILITY.Pending
  ): Promise<string> => {
    const { id } = await database.libraryEntry.create({
      data: {
        id: randomUUID(),
        kind,
        address,
        name: `Name of ${address}`,
        visibility,
        addedBy: ANN,
        createdAt: at,
        updatedAt: at
      }
    })
    return id
  }

  /** The user's mark, as the bots library writes it: the use of the entry, private, and the entry made private when nobody reviewed it. */
  const mark = async (entryId: string): Promise<void> => {
    await bots.changeSources(BOT, VERSION_AUTHOR.User, {
      add: [{ entryId }],
      setPrivate: [{ entryId, private: true }],
      makePrivate: [entryId]
    })
  }

  const stored = async (id: string): Promise<{ visibility: string; name: string; address: string }> =>
    database.libraryEntry.findUniqueOrThrow({ where: { id }, select: { visibility: true, name: true, address: true } })

  const adminVersions = (): Promise<number> =>
    database.botVersion.count({ where: { botId: BOT, author: VERSION_AUTHOR.Admin } })

  /** A transaction that makes the entry private and keeps its row until it is released, as a mark that is not committed yet. */
  const holdingMark = async (id: string): Promise<() => Promise<void>> => {
    let release = (): void => undefined
    let locked = (): void => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    const holding = new Promise<void>((resolve) => (locked = resolve))
    const transaction = database.$transaction(
      async (inner) => {
        await inner.libraryEntry.update({ where: { id }, data: { visibility: LIBRARY_VISIBILITY.Private } })
        locked()
        await gate
      },
      { timeout: 30_000, maxWait: 30_000 }
    )
    await holding
    return async () => {
      release()
      await transaction
    }
  }

  /** Waits until a transaction waits for a row lock. */
  const waitingForLock = async (): Promise<void> => {
    for (let tries = 0; tries < 750; tries += 1) {
      const [row] = await database.$queryRaw<{ count: number }[]>`
        select count(*)::int as count from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`
      if ((row?.count ?? 0) > 0) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    throw new Error('nothing waits for the entry')
  }

  beforeAll(async () => {
    const test = await createTestDatabase('library_private_mark')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    const repository = new PrismaBotRepository(database)
    bots = new Bots(
      repository,
      new BotSchedules(new InMemoryJobQueue()),
      { now: () => later },
      randomUUID,
      largeLimits()
    )
    const bot: StoredBot = {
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
    }
    await repository.create(bot, 10)
    notifier = new RecordingNotifier()
    meanwhile = undefined
    markHeld = false
    review = new LibraryReview(new Racing(database), notifier, { now: () => at })
    admin = new LibraryAdmin(
      new RacingOutlets(database),
      new PrismaLibraryRepository(database),
      bots,
      new InMemoryJobQueue(),
      { now: () => at },
      randomUUID,
      notifier
    )
  })

  describe('the mark comes between the admin’s reading and its write', () => {
    it.each([
      ['an approval', true],
      ['a rejection', false]
    ])('keeps the entry private under %s, with its name and address, and tells nobody', async (_decision, approved) => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      meanwhile = () => mark(id)

      expect(await review.decide(id, approved)).toEqual({ ok: false, error: 'not-found' })

      expect(await stored(id)).toEqual({ visibility: 'private', name: 'Name of news.example', address: 'news.example' })
      expect(await database.libraryEntry.findUniqueOrThrow({ where: { id } })).toMatchObject({ reviewedAt: null })
      expect((await review.entries({})).entries).toEqual([])
      expect(notifier.told).toEqual([])
    })

    it('keeps an outlet private under a switch off, and tells nobody', async () => {
      const id = await entry(LIBRARY_KIND.Outlet, 'site.example')
      meanwhile = () => mark(id)

      expect(await admin.switchOutlet(id, false)).toEqual({ ok: false, error: 'not-found' })

      expect(await stored(id)).toMatchObject({ visibility: 'private' })
      expect((await admin.outlets({})).outlets).toEqual([])
      expect(notifier.told).toEqual([])
    })

    it('keeps an outlet private under a switch on, which a rejected one that turned private meanwhile meets', async () => {
      const id = await entry(LIBRARY_KIND.Outlet, 'site.example', LIBRARY_VISIBILITY.Rejected)
      meanwhile = async () => {
        await database.libraryEntry.update({ where: { id }, data: { visibility: LIBRARY_VISIBILITY.Private } })
      }

      expect(await admin.switchOutlet(id, true)).toEqual({ ok: false, error: 'not-found' })

      expect(await stored(id)).toMatchObject({ visibility: 'private' })
    })

    it.each([
      ['the name', { name: 'Chosen by the admin' }],
      ['the address', { address: 'other.example' }],
      ['the tags', { tags: { topics: ['energy'], country: null, language: null, content: 'news' } }]
    ])(
      'keeps the entry as it was under an edit of %s, writes no version of a bot, and answers not-found',
      async (_what, change) => {
        const id = await entry(LIBRARY_KIND.Domain, 'news.example')
        meanwhile = () => mark(id)

        expect(await review.edit(id, change)).toEqual({ ok: false, error: 'not-found' })

        expect(await stored(id)).toEqual({
          visibility: 'private',
          name: 'Name of news.example',
          address: 'news.example'
        })
        expect(await database.libraryEntry.findUniqueOrThrow({ where: { id } })).toMatchObject({ tags: null })
        expect(await adminVersions()).toBe(0)
        // The bot's first version and the mark's are the only ones
        expect(await database.botVersion.count({ where: { botId: BOT } })).toBe(2)
      }
    )
  })

  describe('the write waits for a mark that is not committed yet', () => {
    it('re-reads the entry after the mark and writes nothing, for a decision', async () => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      markHeld = true

      expect(await review.decide(id, true)).toEqual({ ok: false, error: 'not-found' })

      expect(await stored(id)).toMatchObject({ visibility: 'private' })
      expect(notifier.told).toEqual([])
    })

    it('re-reads the entry after the mark and writes nothing, for an edit of the address', async () => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      const release = await holdingMark(id)
      const editing = review.edit(id, { name: 'Late', address: 'late.example' })
      await waitingForLock()
      await release()

      expect(await editing).toEqual({ ok: false, error: 'not-found' })
      expect(await stored(id)).toEqual({ visibility: 'private', name: 'Name of news.example', address: 'news.example' })
    })
  })

  describe('the decision comes first', () => {
    it('leaves an approved source in the library, and the mark hides it on the user’s bot only', async () => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      expect(await review.decide(id, true)).toMatchObject({ ok: true, value: { visibility: 'approved' } })

      await mark(id)

      expect(await stored(id)).toMatchObject({ visibility: 'approved' })
      expect((await review.entries({})).entries).toMatchObject([{ id, visibility: 'approved' }])
      expect(await database.libraryUse.findMany({ where: { botId: BOT }, select: { private: true } })).toEqual([
        { private: true }
      ])
      expect(notifier.told).toEqual([
        { userId: ANN, kind: NOTIFICATION_KIND.SourceApproved, params: { source: 'Name of news.example' } }
      ])
    })
  })

  describe('the decision comes first, the other cases', () => {
    it('leaves a rejected source rejected for everyone, with the mark on the user’s bot', async () => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      expect(await review.decide(id, false)).toMatchObject({ ok: true, value: { visibility: 'rejected' } })
      await mark(id)
      expect(await stored(id)).toMatchObject({ visibility: 'rejected' })
      expect(await database.libraryUse.findMany({ where: { botId: BOT }, select: { private: true } })).toEqual([
        { private: true }
      ])
    })

    it('leaves an outlet switched off or on as the admin made it, and an edit as written', async () => {
      const outlet = await entry(LIBRARY_KIND.Outlet, 'site.example')
      expect(await admin.switchOutlet(outlet, false)).toMatchObject({ ok: true, value: { on: false } })
      await mark(outlet)
      expect(await stored(outlet)).toMatchObject({ visibility: 'rejected' })
      expect(await admin.switchOutlet(outlet, true)).toMatchObject({ ok: true, value: { on: true } })

      const domain = await entry(LIBRARY_KIND.Domain, 'news.example')
      expect(await review.edit(domain, { name: 'Edited', address: 'edited.example' })).toMatchObject({ ok: true })
      await mark(domain)
      expect(await stored(domain)).toEqual({ visibility: 'private', name: 'Edited', address: 'edited.example' })
    })
  })

  describe('what other users see of a source that stayed private', () => {
    it('lists it for nobody, and suggests it to nobody', async () => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      meanwhile = () => mark(id)
      await review.decide(id, true)
      const library = new Library(
        new PrismaLibraryRepository(database),
        new InMemoryJobQueue(),
        { now: () => at },
        randomUUID
      )
      expect(await library.suggested()).toEqual([])
      expect(await database.libraryEntry.findMany({ where: { visibility: { not: 'private' } } })).toEqual([])
    })
  })

  describe('an edit of the address of an entry that a bot uses already', () => {
    it('holds the bot, then finds the entry private after the mark, and writes no version of the admin', async () => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      await bots.changeSources(BOT, VERSION_AUTHOR.User, { add: [{ entryId: id }] })
      const release = await holdingMark(id)
      const editing = review.edit(id, { address: 'late.example' })
      await waitingForLock()
      await release()

      expect(await editing).toEqual({ ok: false, error: 'not-found' })
      expect(await stored(id)).toMatchObject({ visibility: 'private', address: 'news.example' })
      expect(await adminVersions()).toBe(0)
    })

    it('writes the admin’s version for the bot when the entry is not private', async () => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      await bots.changeSources(BOT, VERSION_AUTHOR.User, { add: [{ entryId: id }] })
      expect(await review.edit(id, { address: 'moved.example' })).toMatchObject({ ok: true })
      expect(await adminVersions()).toBe(1)
    })
  })

  describe('two admins at the same moment', () => {
    it('writes the first decision, refuses the second with a conflict and tells of the first only', async () => {
      const id = await entry(LIBRARY_KIND.Domain, 'news.example')
      const other = new LibraryReview(new PrismaLibraryReviewStore(database), notifier, { now: () => at })
      meanwhile = async () => {
        meanwhile = undefined
        expect(await other.decide(id, false)).toMatchObject({ ok: true, value: { visibility: 'rejected' } })
      }

      expect(await review.decide(id, true)).toEqual({ ok: false, error: 'conflict' })

      expect(await stored(id)).toMatchObject({ visibility: 'rejected' })
      expect(notifier.told.map(({ kind }) => kind)).toEqual([NOTIFICATION_KIND.SourceRejected])
    })

    it('refuses the switch of an outlet that another admin switched first', async () => {
      const id = await entry(LIBRARY_KIND.Outlet, 'site.example')
      meanwhile = async () => {
        meanwhile = undefined
        await database.libraryEntry.update({ where: { id }, data: { visibility: LIBRARY_VISIBILITY.Approved } })
      }

      expect(await admin.switchOutlet(id, false)).toEqual({ ok: false, error: 'conflict' })

      expect(await stored(id)).toMatchObject({ visibility: 'approved' })
      expect(notifier.told).toEqual([])
    })
  })
})
