import { randomUUID } from 'node:crypto'
import { LIBRARY_ORDER, LIBRARY_PAGE_SIZE, type BotConfiguration, type LibrarySearch } from '@quaerentor/contracts'
import { LAST_RUN_STATES, RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import { LibraryList } from '../../src/bots-library/application/library-list.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryListStore } from '../../src/bots-library/infrastructure/prisma-library-list-store.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { seedSnapshot } from '../support/snapshots.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const day = (date: number, hour = 10): Date => new Date(Date.UTC(2026, 11, date, hour))
const at = day(20)
const [ANN, BOB, CAT] = [randomUUID(), randomUUID(), randomUUID()]

const SEARCH: LibrarySearch = { text: '', tags: [], order: LIBRARY_ORDER.Newest, page: 1 }

describe('the list of the bots library, over the store (task 25.3)', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository
  let list: LibraryList

  /** A bot of a user with the settings given, published on a day (and with the profile given), with its own newest version. */
  async function publish(
    userId: string,
    name: string,
    settings: Partial<BotConfiguration> = {},
    profile: { published?: boolean; description?: string; promotedOrder?: number; publishedAt?: Date } = {}
  ): Promise<string> {
    const id = randomUUID()
    const stored: StoredBot = {
      id,
      userId,
      name,
      state: 'active',
      runnerGroup: 'default',
      version: 1,
      configuration: { ...ownerConfiguration, ...settings },
      tokens: [],
      createdAt: at,
      updatedAt: at
    }
    await bots.create(stored, 100)
    await database.botProfile.create({
      data: {
        botId: id,
        published: profile.published ?? true,
        publishedAt: profile.publishedAt ?? at,
        description: profile.description ?? '',
        promotedOrder: profile.promotedOrder ?? null,
        createdAt: at,
        updatedAt: at
      }
    })
    if (profile.published ?? true) await seedSnapshot(database, id, { at })
    return id
  }

  /** What "Update in the library" does to the snapshots: the public one is made again of the bot as it is saved now. */
  async function update(id: string): Promise<void> {
    await database.botSnapshot.deleteMany({ where: { botId: id } })
    await seedSnapshot(database, id, { at })
  }

  const names = async (search: Partial<LibrarySearch> = {}): Promise<string[]> =>
    (await list.search({ ...SEARCH, ...search })).cards.map(({ name }) => name)

  async function run(botId: string, trigger: string, state: string, createdAt: Date, userId = ANN): Promise<void> {
    await database.run.create({
      data: {
        id: randomUUID(),
        botId,
        userId,
        botVersion: 1,
        trigger,
        state,
        stages: {},
        createdAt,
        updatedAt: createdAt
      }
    })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_list')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
    list = new LibraryList(new PrismaLibraryListStore(database), new PrismaLibraryCounts(database))
  })

  beforeEach(async () => {
    await database.run.deleteMany()
    await database.botLike.deleteMany()
    await database.botProfile.deleteMany()
    await database.botLandingList.deleteMany()
    await database.botLandingSettings.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    for (const id of [ANN, BOB, CAT]) await createUser(database, id, at)
    for (const [id, name] of [
      [ANN, 'Ann'],
      [BOB, 'Bob'],
      [CAT, 'Cat']
    ] as const) {
      await database.user.update({ where: { id }, data: { name } })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('what it finds', () => {
    it('finds a bot by a part of its name in any case, by its description and by a tag, and never one that is not public', async () => {
      await publish(ANN, 'Kyiv Weather', { tags: ['Weather', 'Kyiv'] }, { description: 'Rain and sun, every morning' })
      await publish(BOB, 'Crypto prices', { tags: ['money'] }, { description: 'Coins of the day' })
      await publish(CAT, 'Hidden weather', { tags: ['weather'] }, { published: false })

      expect(await names({ text: 'kyiv' })).toEqual(['Kyiv Weather'])
      expect(await names({ text: 'COIN' })).toEqual(['Crypto prices'])
      expect(await names({ text: 'rain and' })).toEqual(['Kyiv Weather'])
      expect(await names({ text: 'money' })).toEqual(['Crypto prices'])
      expect(await names({ text: 'weather' })).toEqual(['Kyiv Weather'])
      expect(await names({ text: 'nothing like it' })).toEqual([])
    })

    it('reads the characters of a search as letters, never as a pattern', async () => {
      await publish(ANN, '100% sure')
      await publish(BOB, 'Fifty')

      expect(await names({ text: '%' })).toEqual(['100% sure'])
      expect(await names({ text: '_' })).toEqual([])
    })

    it('keeps the bots that have every tag asked, in any case', async () => {
      await publish(ANN, 'A', { tags: ['News', 'Sport'] })
      await publish(BOB, 'B', { tags: ['news'] })
      await publish(CAT, 'C', { tags: ['sport'] })

      expect((await names({ tags: ['news'] })).sort()).toEqual(['A', 'B'])
      expect(await names({ tags: ['news', 'sport'] })).toEqual(['A'])
      expect(await names({ tags: ['sport', 'weather'] })).toEqual([])
    })

    it('keeps the bots of the language asked, the language of their snapshot', async () => {
      const english = await publish(ANN, 'English one', { language: 'en' })
      await publish(BOB, 'Ukrainian one', { language: 'uk' })
      await publish(CAT, 'Russian one', { language: 'ru' })

      expect(await names({ language: 'en' })).toEqual(['English one'])
      expect(await names({ language: 'ru' })).toEqual(['Russian one'])

      // A save of the bot in another language moves it when its user updates the bot in the library, and not before
      const stored = await database.bot.findUniqueOrThrow({ where: { id: english } })
      await bots.saveVersion(ANN, english, {
        version: stored.version,
        configuration: { ...ownerConfiguration, language: 'ru' },
        at
      })
      expect(await names({ language: 'ru' })).toEqual(['Russian one'])
      expect(await names({ language: 'en' })).toEqual(['English one'])
      await update(english)
      expect((await names({ language: 'ru' })).sort()).toEqual(['English one', 'Russian one'])
      expect(await names({ language: 'en' })).toEqual([])
    })

    it('lists a bot whose snapshot holds no known language, with no language, and finds it by no language', async () => {
      const id = await publish(ANN, 'No language')
      await database.botSnapshot.updateMany({ where: { botId: id }, data: { language: null } })

      expect(await names({})).toEqual(['No language'])
      expect(await names({ language: 'uk' })).toEqual([])
    })

    it('finds a bot by what its snapshot says and not by what the bot says now, by its name, its description and its tags', async () => {
      const id = await publish(ANN, 'Rain report', { tags: ['weather'] }, { description: 'Clouds' })
      await database.bot.update({ where: { id }, data: { name: 'Sun report' } })
      await database.botProfile.update({ where: { botId: id }, data: { description: 'Sunshine' } })
      const stored = await database.bot.findUniqueOrThrow({ where: { id } })
      await bots.saveVersion(ANN, id, {
        version: stored.version,
        configuration: { ...ownerConfiguration, tags: ['sport'] },
        at
      })

      for (const text of ['Rain', 'Clouds', 'weather']) expect(await names({ text })).toEqual(['Rain report'])
      for (const text of ['Sun report', 'Sunshine', 'sport']) expect(await names({ text })).toEqual([])
      expect((await list.search({ ...SEARCH, tags: ['sport'] })).cards).toEqual([])

      await update(id)

      for (const text of ['Rain', 'Clouds', 'weather']) expect(await names({ text })).toEqual([])
      for (const text of ['Sun report', 'Sunshine', 'sport']) expect(await names({ text })).toEqual(['Sun report'])
    })

    it('finds none of the bots that the one rule keeps out', async () => {
      const blocked = await publish(ANN, 'Blocked', { tags: ['x'] })
      await database.botProfile.update({ where: { botId: blocked }, data: { blockedAt: at } })
      const waiting = await publish(BOB, 'Waiting', { tags: ['x'] })
      await database.botProfile.update({ where: { botId: waiting }, data: { review: 'waiting' } })
      const deleted = await publish(CAT, 'Deleted', { tags: ['x'] })
      await database.bot.update({ where: { id: deleted }, data: { deletedAt: at } })
      await publish(ANN, 'Shown', { tags: ['x'] })

      for (const search of [{}, { text: 'x' }, { tags: ['x'] }, { text: 'Blocked' }, { language: 'uk' as const }]) {
        const found = await names(search)
        expect(found).not.toEqual(expect.arrayContaining(['Blocked']))
        expect(found).not.toEqual(expect.arrayContaining(['Waiting']))
        expect(found).not.toEqual(expect.arrayContaining(['Deleted']))
      }
      expect(await names()).toEqual(['Shown'])
    })
  })

  describe('the order', () => {
    it('puts the promoted first, by their own order, whatever else is asked', async () => {
      const plain = await publish(ANN, 'Plain', {}, { publishedAt: day(21) })
      await publish(BOB, 'Second promoted', {}, { promotedOrder: 2, publishedAt: day(1) })
      await publish(CAT, 'First promoted', {}, { promotedOrder: 1, publishedAt: day(2) })
      await database.botLike.create({ data: { botId: plain, userId: BOB, createdAt: at } })

      for (const order of Object.values(LIBRARY_ORDER)) {
        expect(await names({ order })).toEqual(['First promoted', 'Second promoted', 'Plain'])
      }
      const [first] = (await list.search(SEARCH)).cards
      expect(first?.promoted).toBe(true)
    })

    it('orders by likes (the owner’s own like counts for nothing), the newest first among equals', async () => {
      const older = await publish(ANN, 'Older', {}, { publishedAt: day(1) })
      const liked = await publish(BOB, 'Liked', {}, { publishedAt: day(2) })
      await publish(CAT, 'Newest', {}, { publishedAt: day(3) })
      await database.botLike.createMany({
        data: [
          { botId: liked, userId: ANN, createdAt: at },
          { botId: liked, userId: CAT, createdAt: at },
          { botId: older, userId: ANN, createdAt: at }
        ]
      })

      const { cards } = await list.search({ ...SEARCH, order: LIBRARY_ORDER.Likes })

      expect(cards.map(({ name, likes }) => [name, likes])).toEqual([
        ['Liked', 2],
        ['Newest', 0],
        ['Older', 0]
      ])
    })

    it('orders by the last finished real run, and a preview, a test and a skipped run are no last run', async () => {
      const early = await publish(ANN, 'Early', {}, { publishedAt: day(3) })
      const late = await publish(BOB, 'Late', {}, { publishedAt: day(2) })
      const never = await publish(CAT, 'Never', {}, { publishedAt: day(1) })
      await run(early, RUN_TRIGGER.Scheduled, RUN_STATE.Published, day(5))
      await run(late, RUN_TRIGGER.Manual, RUN_STATE.Published, day(7, 8))
      await run(late, RUN_TRIGGER.Scheduled, RUN_STATE.Published, day(6))
      // These count for nothing: a preview, a test, a channel test, a skipped run and one that has not finished
      await run(early, RUN_TRIGGER.Preview, RUN_STATE.Previewed, day(15))
      await run(early, RUN_TRIGGER.Test, RUN_STATE.Published, day(16))
      await run(early, RUN_TRIGGER.ChannelTest, RUN_STATE.Published, day(17))
      await run(early, RUN_TRIGGER.Scheduled, RUN_STATE.Skipped, day(18))
      await run(early, RUN_TRIGGER.Scheduled, RUN_STATE.Searching, day(19))

      const { cards } = await list.search({ ...SEARCH, order: LIBRARY_ORDER.LastRun })

      expect(cards.map(({ name, lastRunDay }) => [name, lastRunDay])).toEqual([
        ['Late', '2026-12-07'],
        ['Early', '2026-12-05'],
        ['Never', null]
      ])
      expect(never).toBeDefined()
    })

    it('orders by the newest', async () => {
      await publish(ANN, 'One', {}, { publishedAt: day(1) })
      await publish(BOB, 'Three', {}, { publishedAt: day(3) })
      await publish(CAT, 'Two', {}, { publishedAt: day(2) })

      expect(await names({ order: LIBRARY_ORDER.Newest })).toEqual(['Three', 'Two', 'One'])
    })

    it('says which states end a run that counts', () => {
      expect(LAST_RUN_STATES).toContain(RUN_STATE.Published)
      expect(LAST_RUN_STATES).not.toContain(RUN_STATE.Skipped)
      expect(LAST_RUN_STATES).not.toContain(RUN_STATE.Searching)
    })
  })

  describe('the pages and what the filters offer', () => {
    it('gives a page of the cards, the last one when the page asked is past it, and the count of all', async () => {
      const total = LIBRARY_PAGE_SIZE + 3
      for (let number = 0; number < total; number += 1) {
        await publish(
          [ANN, BOB, CAT][number % 3] ?? ANN,
          `Bot ${String(number).padStart(2, '0')}`,
          {},
          { publishedAt: day(1, number % 24) }
        )
      }

      const first = await list.search({ ...SEARCH, page: 1 })
      const last = await list.search({ ...SEARCH, page: 2 })
      const past = await list.search({ ...SEARCH, page: 9 })

      expect([first.total, first.cards.length, first.pageSize]).toEqual([total, LIBRARY_PAGE_SIZE, LIBRARY_PAGE_SIZE])
      expect([last.page, last.cards.length]).toEqual([2, 3])
      expect([past.page, past.cards.length]).toEqual([2, 3])
      expect(new Set([...first.cards, ...last.cards].map(({ id }) => id)).size).toBe(total)
    })

    it('says nothing is there for an empty library', async () => {
      expect(await list.search(SEARCH)).toEqual({
        cards: [],
        total: 0,
        page: 1,
        pageSize: LIBRARY_PAGE_SIZE,
        tags: [],
        languages: []
      })
    })

    it('offers the tags and the languages of the bots, each with how many, and narrows one by the other filter', async () => {
      await publish(ANN, 'A', { tags: ['news', 'sport'], language: 'uk' })
      await publish(BOB, 'B', { tags: ['news'], language: 'en' })
      await publish(CAT, 'C', { tags: ['money'], language: 'en' })

      const all = await list.search(SEARCH)
      expect(all.tags).toEqual([
        { tag: 'news', count: 2 },
        { tag: 'money', count: 1 },
        { tag: 'sport', count: 1 }
      ])
      expect(all.languages).toEqual([
        { language: 'en', count: 2 },
        { language: 'uk', count: 1 }
      ])

      const english = await list.search({ ...SEARCH, language: 'en' })
      expect(english.tags).toEqual([
        { tag: 'money', count: 1 },
        { tag: 'news', count: 1 }
      ])
      const news = await list.search({ ...SEARCH, tags: ['news'] })
      expect(news.languages).toEqual([
        { language: 'en', count: 1 },
        { language: 'uk', count: 1 }
      ])
    })

    it('never names the tags of a bot that is not public', async () => {
      await publish(ANN, 'Shown', { tags: ['open'] })
      await publish(BOB, 'Hidden', { tags: ['secret'] }, { published: false })

      expect((await list.search(SEARCH)).tags.map(({ tag }) => tag)).toEqual(['open'])
    })
  })

  describe('what the store leaves out', () => {
    it('leaves out a published bot that has no moment of publishing, and a card of a snapshot with no settings that can be read', async () => {
      const unmarked = await publish(ANN, 'No moment')
      await database.botProfile.update({ where: { botId: unmarked }, data: { publishedAt: null } })
      const empty = await publish(BOB, 'No settings')
      await database.botSnapshot.updateMany({ where: { botId: empty }, data: { settings: {} } })
      const store = new PrismaLibraryListStore(database)

      expect((await store.matching('')).map(({ id }) => id)).toEqual([empty])
      const cards = await store.cards([empty, unmarked])
      expect(cards.map(({ id, content }) => [id, content === null])).toEqual(
        expect.arrayContaining([
          [empty, true],
          [unmarked, false]
        ])
      )
      expect(await store.lastRuns([])).toEqual(new Map())
    })
  })

  describe('the bots of the landing page by language (task 25.8, I-234)', () => {
    /** Puts bots in the list of a language, in the order given. */
    const put = async (
      language: string,
      botIds: readonly string[],
      numbers?: { shown: number; reserve: number }
    ): Promise<void> => {
      await database.botLandingList.upsert({
        where: { language },
        create: { language, version: 1, updatedAt: at },
        update: {}
      })
      await database.botLandingBot.deleteMany({ where: { language } })
      await database.botLandingBot.createMany({
        data: botIds.map((botId, index) => ({ language, botId, position: index + 1 }))
      })
      if (numbers !== undefined) {
        await database.botLandingSettings.upsert({
          where: { id: 1 },
          create: { id: 1, ...numbers, updatedAt: at },
          update: numbers
        })
      }
    }

    it('lists the public bots of a language in the order of its list, as cards, and leaves out those of the others', async () => {
      const third = await publish(ANN, 'Third', {}, { publishedAt: day(1) })
      const second = await publish(BOB, 'Second', {}, { publishedAt: day(2) })
      const first = await publish(CAT, 'First', {}, { publishedAt: day(3) })
      const unlisted = await publish(ANN, 'Unlisted')
      await put('uk', [first, second, third])
      await put('en', [third, first])

      expect(await new PrismaLibraryListStore(database).landing('uk')).toEqual([first, second, third])
      expect((await list.landing('uk')).cards.map(({ name }) => name)).toEqual(['First', 'Second', 'Third'])
      expect((await list.landing('en')).cards.map(({ name }) => name)).toEqual(['Third', 'First'])
      expect((await list.landing('fr')).cards).toEqual([])
      expect((await list.landing('uk')).cards.map(({ id }) => id)).not.toContain(unlisted)
    })

    it('leaves a bot out as soon as it is not public, and brings it back in its place when it is again', async () => {
      const shown = await publish(ANN, 'Shown')
      const unpublished = await publish(BOB, 'Unpublished', {}, { published: false })
      const blocked = await publish(CAT, 'Blocked')
      const deleted = await publish(ANN, 'Deleted')
      const unnamed = await publish(BOB, 'Unnamed author')
      await put('uk', [shown, unpublished, blocked, deleted, unnamed])
      await database.botProfile.update({ where: { botId: blocked }, data: { blockedAt: at, blockedReason: 'Spam' } })
      await database.bot.update({ where: { id: deleted }, data: { deletedAt: at } })
      await database.user.update({ where: { id: BOB }, data: { name: null } })
      const named = async (): Promise<string[]> => (await list.landing('uk')).cards.map(({ name }) => name)

      expect(await named()).toEqual(['Shown'])

      await database.botProfile.update({ where: { botId: blocked }, data: { blockedAt: null, blockedReason: null } })
      await database.botProfile.update({ where: { botId: unnamed }, data: { anonymous: true } })

      expect(await named()).toEqual(['Shown', 'Blocked', 'Unnamed author'])
    })

    it('shows none for an empty list, and six by default', async () => {
      await publish(ANN, 'Plain')
      expect((await list.landing('uk')).cards).toEqual([])

      const ids: string[] = []
      for (const name of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) ids.push(await publish(ANN, name))
      await put('uk', ids)

      expect(await new PrismaLibraryListStore(database).landing('uk')).toEqual(ids.slice(0, 6))
    })

    it('shows as many as the admin set, the next bot of the reserve taking the place of one that leaves, and none past both numbers', async () => {
      const ids: string[] = []
      for (const name of ['A', 'B', 'C', 'D']) ids.push(await publish(ANN, name))
      const store = new PrismaLibraryListStore(database)

      // Two shown, one in reserve: the fourth bot is past both numbers, and stays in the list unseen
      await put('uk', ids, { shown: 2, reserve: 1 })
      expect(await store.landing('uk')).toEqual(ids.slice(0, 2))
      await database.botProfile.update({ where: { botId: ids[0] }, data: { published: false } })
      expect(await store.landing('uk')).toEqual(ids.slice(1, 3))
      await database.botProfile.update({ where: { botId: ids[1] }, data: { published: false } })
      expect(await store.landing('uk')).toEqual([ids[2]])
      await database.botProfile.updateMany({ where: { botId: { in: ids.slice(0, 2) } }, data: { published: true } })
      expect(await store.landing('uk')).toEqual(ids.slice(0, 2))

      // With no reserve, a bot that leaves leaves a visitor one bot fewer
      await put('uk', ids, { shown: 2, reserve: 0 })
      await database.botProfile.update({ where: { botId: ids[0] }, data: { published: false } })
      expect(await store.landing('uk')).toEqual([ids[1]])
    })
  })

  describe('a card', () => {
    it('holds what the public view shows of the bot, as it was typed, with the beginning of the description and the day of its last run', async () => {
      const id = await publish(
        ANN,
        'Digest https://t.me/ownchannel?key=sk-abcdefghijklmnopqrstuv',
        { tags: ['News'], language: 'en' },
        { description: `${'Word '.repeat(60)}end` }
      )
      await database.botProfile.update({
        where: { botId: id },
        data: { imageKey: 'bot-images/a.jpg', coverColor: 'teal' }
      })
      await update(id)
      await run(id, RUN_TRIGGER.Scheduled, RUN_STATE.Published, day(9, 23))

      const [card] = (await list.search(SEARCH)).cards

      expect(card).toMatchObject({
        id,
        name: 'Digest https://t.me/ownchannel?key=sk-abcdefghijklmnopqrstuv',
        tags: ['News'],
        language: 'en',
        image: '/api/files/bot-images/a.jpg',
        coverImage: null,
        coverColor: 'teal',
        lastRunDay: '2026-12-09',
        likes: 0,
        promoted: false
      })
      expect(card?.description.length).toBeLessThanOrEqual(161)
      expect(card?.description.endsWith('…')).toBe(true)
    })
  })
})
