import { randomUUID } from 'node:crypto'
import { LIBRARY_TASK, libraryQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { applyUses, type UsesChange } from '../../src/bot-versions/index.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { CheckFeeds } from '../../src/library/application/check-feeds.js'
import { LibraryCopies } from '../../src/library/application/library-copies.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { Library, LIBRARY_FAILURE } from '../../src/library/index.js'
import { createLogger } from '../../src/logging/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createTestDatabase } from './support/test-database.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

const ANN = 'a0000000-0000-4000-8000-00000000000a'
const BEN = 'b0000000-0000-4000-8000-00000000000b'
const CAL = 'd0000000-0000-4000-8000-00000000000d'
const at = new Date('2026-12-12T04:00:00Z')
const bot = (n: number): string => `c0000000-0000-4000-8000-00000000000${String(n)}`

describe('the shared library of sources in the store', () => {
  const log = createLogger({ service: 'api', level: 'silent' })
  let database: Database
  let drop: () => Promise<void>
  let library: Library
  let sent: unknown[]

  beforeAll(async () => {
    const test = await createTestDatabase('library')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  /** A change of a bot's uses, as the transaction of a version writes it (I-207). */
  const applied = (botId: string, change: UsesChange): Promise<void> =>
    database.$transaction((transaction) => applyUses(transaction, botId, change, at))

  beforeEach(async () => {
    await database.libraryEntry.deleteMany()
    sent = []
    const memory = new InMemoryJobQueue()
    const queue: JobQueue = Object.assign(Object.create(memory) as JobQueue, {
      send: (_queue: unknown, payload: unknown) => {
        sent.push(payload)
        return Promise.resolve()
      }
    })
    library = new Library(new PrismaLibraryRepository(database), queue, { now: () => at }, randomUUID)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it("keeps a user's source theirs at once, anonymous to others, and suggests it to another user after an admin's approval", async () => {
    const added = await library.add(ANN, {
      kind: 'feed',
      address: 'https://www.news.example/rss',
      name: 'News',
      private: false
    })
    if (!added.ok) throw new Error('the feed was not added')
    expect(added.value).toMatchObject({
      visibility: 'pending',
      address: 'https://news.example/rss',
      feedState: 'answering'
    })
    expect(sent).toEqual([{ task: LIBRARY_TASK.ProposeTags, entryId: added.value.id, userId: ANN }])
    expect((await library.visibleTo(ANN)).map((entry) => entry.id)).toEqual([added.value.id])
    expect(await library.visibleTo(BEN)).toEqual([])

    const again = await library.add(BEN, {
      kind: 'feed',
      address: 'https://news.example/rss',
      name: 'Same',
      private: false
    })
    expect(again.ok && again.value.id).toBe(added.value.id)
    expect(sent).toHaveLength(1)

    expect((await library.review(added.value.id, true)).ok).toBe(true)
    expect(await library.review(added.value.id, false)).toEqual({ ok: false, error: LIBRARY_FAILURE.NotFound })
    expect((await library.visibleTo(BEN)).map((entry) => [entry.id, entry.visibility])).toEqual([
      [added.value.id, 'approved']
    ])
    expect(
      await library.add(ANN, { kind: 'feed', address: 'http://plain.example/rss', name: 'x', private: false })
    ).toEqual({
      ok: false,
      error: LIBRARY_FAILURE.BadAddress
    })
  })

  it('never shows a private source to others, and suggests a pending one once several users choose it', async () => {
    const own = await library.add(ANN, { kind: 'domain', address: 'secret.example', name: 'Mine', private: true })
    const shared = await library.add(ANN, {
      kind: 'outlet',
      address: 'https://outlet.example/a',
      name: 'Outlet',
      private: false
    })
    if (!own.ok || !shared.ok) throw new Error('the sources were not added')
    const theirs = await library.add(BEN, {
      kind: 'domain',
      address: 'secret.example',
      name: 'Also mine',
      private: true
    })
    expect(theirs.ok && theirs.value.id).not.toBe(own.value.id)

    // The bots are there before they use anything: a bot that is gone chose nothing
    for (const [n, userId] of [
      [1, ANN],
      [2, BEN],
      [3, CAL]
    ] as const) {
      await database.user.upsert({
        where: { id: userId },
        create: { id: userId, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at },
        update: {}
      })
      await database.bot.create({
        data: { id: bot(n), userId, name: 'News', state: 'active', version: 1, createdAt: at, updatedAt: at }
      })
    }
    await library.useBy(ANN, bot(1), [own.value.id, shared.value.id])
    await library.useBy(BEN, bot(2), [own.value.id, shared.value.id])
    expect(await library.suggested()).toEqual([])
    await library.useBy(CAL, bot(3), [shared.value.id])
    expect(await database.libraryUse.count({ where: { entryId: own.value.id } })).toBe(1)
    expect((await library.suggested()).map((entry) => [entry.id, entry.botsUsing])).toEqual([[shared.value.id, 3]])
    expect((await library.visibleTo(BEN)).map((entry) => entry.id).sort()).toEqual(
      [shared.value.id, theirs.ok ? theirs.value.id : ''].sort()
    )

    // The readers of a feed's entry are its bots with their users, deleted bots aside
    const readers = async (): Promise<string[]> =>
      (await new PrismaLibraryRepository(database).readersOf(shared.value.id)).map(
        ({ userId, botId }) => `${userId} ${botId}`
      )
    expect((await readers()).sort()).toEqual([`${ANN} ${bot(1)}`, `${BEN} ${bot(2)}`, `${CAL} ${bot(3)}`].sort())
    await database.bot.update({ where: { id: bot(3) }, data: { deletedAt: at } })
    expect((await readers()).sort()).toEqual([`${ANN} ${bot(1)}`, `${BEN} ${bot(2)}`].sort())
    await database.bot.update({ where: { id: bot(3) }, data: { deletedAt: null } })

    await library.useBy(ANN, bot(1), [])
    expect(await library.suggested()).toEqual([])
  })

  it('counts the different users who chose an entry in a bot that is no copy of a public bot, and every bot beside it (I-206)', async () => {
    const bid = (n: number): string => `c0000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
    for (const id of [ANN, BEN, CAL]) {
      await database.user.upsert({
        where: { id },
        create: { id, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at },
        update: {}
      })
    }
    await database.botCopy.deleteMany()
    const make = async (n: number, userId: string, copyOf?: number): Promise<void> => {
      await database.bot.upsert({
        where: { id: bid(n) },
        create: { id: bid(n), userId, name: 'Bot', state: 'active', version: 1, createdAt: at, updatedAt: at },
        update: { userId, deletedAt: null }
      })
      if (copyOf !== undefined) {
        await database.botCopy.create({ data: { copyBotId: bid(n), sourceBotId: bid(copyOf), userId, createdAt: at } })
      }
    }
    const store = new PrismaLibraryRepository(database)
    const entryOf = async (address: string, bots: readonly number[]): Promise<string> => {
      const added = await library.add(ANN, { kind: 'domain', address, name: address, private: false })
      if (!added.ok) throw new Error('the site was not added')
      for (const n of bots) await store.addUse(bid(n), added.value.id, at)
      return added.value.id
    }
    const counts = async (id: string): Promise<unknown> => {
      const entry = await store.get(id)
      return [entry?.botsUsing, entry?.usersChosen]
    }
    const suggested = async (): Promise<string[]> => (await store.suggestible(3)).map(({ id }) => id)

    // One user with three bots of their own
    for (const n of [1, 2, 3]) await make(n, ANN)
    const alone = await entryOf('alone.example', [1, 2, 3])
    expect(await counts(alone)).toEqual([3, 1])

    // One user with a bot and two duplicates of it, which are bots of theirs with no row of a copy
    for (const n of [4, 5, 6]) await make(n, BEN)
    const duplicated = await entryOf('duplicated.example', [4, 5, 6])
    expect(await counts(duplicated)).toEqual([3, 1])
    expect(await suggested()).toEqual([])

    // Three users with one bot each
    await make(7, ANN)
    await make(8, BEN)
    await make(9, CAL)
    const three = await entryOf('three.example', [7, 8, 9])
    expect(await counts(three)).toEqual([3, 3])
    expect(await suggested()).toEqual([three])

    // Three users of whom one has only a copy of a public bot: two choices, and the copy still counts for the privacy of the source
    await make(10, CAL, 7)
    const copied = await entryOf('copied.example', [7, 8, 10])
    expect(await counts(copied)).toEqual([3, 2])
    expect((await store.usesOf(bid(10))).map(({ entry }) => entry.usersChosen)).toEqual([2])
    expect(await suggested()).toEqual([three])

    // A deleted bot chose nothing any more, though its use stays among those that the privacy of a source counts; a copy whose original is gone is still a copy
    await database.bot.update({ where: { id: bid(9) }, data: { deletedAt: at } })
    expect(await counts(three)).toEqual([3, 2])
    expect(await suggested()).toEqual([])
    await database.bot.update({ where: { id: bid(9) }, data: { deletedAt: null } })
    await database.libraryUse.deleteMany({ where: { botId: bid(7) } })
    await database.bot.delete({ where: { id: bid(7) } })
    expect(await database.botCopy.count()).toBe(1)
    expect(await counts(copied)).toEqual([2, 1])
  })

  it("gives a bot's set, those its runs found marked, and takes entries from it", async () => {
    const own = await library.add(ANN, {
      kind: 'outlet',
      address: 'site.example',
      name: 'Site',
      private: true
    })
    if (!own.ok) throw new Error('the site was not added')
    await database.user.upsert({
      where: { id: ANN },
      create: { id: ANN, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at },
      update: {}
    })
    await database.bot.upsert({
      where: { id: bot(1) },
      create: { id: bot(1), userId: ANN, name: 'Bot', state: 'active', version: 1, createdAt: at, updatedAt: at },
      update: { deletedAt: null }
    })
    const store = new PrismaLibraryRepository(database)
    await store.addUse(bot(1), own.value.id, at)
    await store.addUse(bot(1), own.value.id, at)

    expect(await store.usesOf(bot(1))).toEqual([
      { entry: { ...own.value, botsUsing: 1, usersChosen: 1 }, found: false, private: false }
    ])
    await applied(bot(1), { remove: [own.value.id] })
    expect(await store.usesOf(bot(1))).toEqual([])
  })

  it("marks a bot's use of an entry private and takes the mark off, makes a pending entry private once, and carries the mark to a copy (I-197)", async () => {
    const shared = await library.add(ANN, { kind: 'domain', address: 'marked.example', name: 'Marked', private: false })
    if (!shared.ok) throw new Error('the site was not added')
    const store = new PrismaLibraryRepository(database)
    await store.addUse(bot(8), shared.value.id, at)
    await store.addUse(bot(9), shared.value.id, at)

    await applied(bot(8), { setPrivate: [{ entryId: shared.value.id, private: true }] })
    expect((await store.usesOf(bot(8))).map(({ private: isPrivate }) => isPrivate)).toEqual([true])
    // The mark is the bot's own: another bot of the entry reads it as it was
    expect((await store.usesOf(bot(9))).map(({ private: isPrivate }) => isPrivate)).toEqual([false])
    await store.copyUses(bot(8), bot(3), at)
    expect((await store.usesOf(bot(3))).map(({ private: isPrivate }) => isPrivate)).toEqual([true])
    await applied(bot(8), { setPrivate: [{ entryId: shared.value.id, private: false }] })
    expect((await store.usesOf(bot(8))).map(({ private: isPrivate }) => isPrivate)).toEqual([false])

    await applied(bot(8), { makePrivate: [shared.value.id] })
    expect((await store.get(shared.value.id))?.visibility).toBe('private')
    // One that was reviewed is not taken back
    const approved = await library.add(ANN, {
      kind: 'domain',
      address: 'reviewed.example',
      name: 'Reviewed',
      private: false
    })
    if (!approved.ok) throw new Error('the site was not added')
    await library.review(approved.value.id, true)
    await applied(bot(8), { makePrivate: [approved.value.id] })
    expect((await store.get(approved.value.id))?.visibility).toBe('approved')
  })

  it("gives a copy of a bot the set of its original, and leaves the original's (I-60)", async () => {
    const own = await library.add(ANN, {
      kind: 'outlet',
      address: 'copied.example',
      name: 'Copied',
      private: true
    })
    if (!own.ok) throw new Error('the site was not added')
    const store = new PrismaLibraryRepository(database)
    await store.addUse(bot(4), own.value.id, at)

    // The copy is its user's own bot, as the cabinet makes it, and a guest's copy is another user's (task 22.1)
    const stranger = 'a0000000-0000-4000-8000-0000000000b0'
    for (const id of [ANN, stranger]) {
      await database.user.upsert({
        where: { id },
        create: { id, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at },
        update: {}
      })
    }
    for (const [n, userId] of [
      [5, ANN],
      [8, stranger]
    ] as const) {
      await database.bot.upsert({
        where: { id: bot(n) },
        create: { id: bot(n), userId, name: 'Bot', state: 'active', version: 1, createdAt: at, updatedAt: at },
        update: { userId, deletedAt: null }
      })
    }

    await new LibraryCopies(store, { now: () => at }).copy(bot(4), bot(5))
    await new LibraryCopies(store, { now: () => at }).copy(bot(4), bot(8))
    await store.copyUses(bot(6), bot(7), at)

    expect((await store.usesOf(bot(5))).map(({ entry }) => entry.id)).toEqual([own.value.id])
    // What its author keeps private is not given to another user's copy: the address of a feed may hold a key
    expect(await store.usesOf(bot(8))).toEqual([])
    expect(await store.usesOf(bot(4))).toHaveLength(1)
    expect(await store.usesOf(bot(7))).toEqual([])
  })

  it('marks a feed that stopped answering dead by the periodic check, and suggests it no more', async () => {
    const feed = await library.add(ANN, {
      kind: 'feed',
      address: 'https://gone.example/rss',
      name: 'Gone',
      private: false
    })
    if (!feed.ok) throw new Error('the feed was not added')
    await library.review(feed.value.id, true)
    const repository = new PrismaLibraryRepository(database)
    const checks = new CheckFeeds(
      repository,
      { answers: () => Promise.resolve(false) },
      { now: () => at },
      log,
      new RecordingNotifier()
    )
    for (let check = 0; check < 3; check += 1) await checks.check()
    expect(await repository.get(feed.value.id)).toMatchObject({ feedState: 'dead', failedChecks: 3 })
    expect(await library.suggested()).toEqual([])
    await repository.setTags(
      feed.value.id,
      { topics: ['news'], country: null, language: 'English', content: 'news' },
      at
    )
    expect((await repository.get(feed.value.id))?.tags).toMatchObject({ topics: ['news'] })
  })

  it('keeps the repeated check of the feeds in the queue', async () => {
    const queue = new InMemoryJobQueue()
    await new Library(new PrismaLibraryRepository(database), queue, { now: () => at }, randomUUID).scheduleChecks()
    expect(await queue.scheduleIds(libraryQueue)).toEqual([LIBRARY_TASK.CheckFeeds, LIBRARY_TASK.FindFeeds])
  })
})
