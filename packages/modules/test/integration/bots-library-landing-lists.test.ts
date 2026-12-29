import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type BotConfiguration, LANDING_MARK, landingMarksOf, type SiteLanguage } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { LandingLists } from '../../src/bots-library/application/landing-lists.js'
import { LibraryAdmin } from '../../src/bots-library/application/library-admin.js'
import { PrismaLandingListsStore } from '../../src/bots-library/infrastructure/prisma-landing-lists-store.js'
import { PrismaLibraryAdminStore } from '../../src/bots-library/infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryListStore } from '../../src/bots-library/infrastructure/prisma-library-list-store.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { seedSnapshot } from '../support/snapshots.js'
import { createTestDatabase } from './support/test-database.js'

// The bots of the landing page by language (I-234), over the stores: a full list, the two numbers raised and lowered with bots past them, a bot that stops being
// public and comes back with and without a reserve, the copied order, two admins at once, the one notice, and the migration with places and with none.

const NO_PREVIEW = { reviewOf: () => Promise.resolve(null), follow: () => Promise.resolve() }
const NO_LOG = { warn: () => undefined }
const NO_IMAGES = { discardUnused: () => Promise.resolve() }
const day = (date: number, hour = 10): Date => new Date(Date.UTC(2026, 11, date, hour))
const at = day(20)
const [ANN, BOB] = [randomUUID(), randomUUID()]

describe('the bots of the landing page by language', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository
  let notifier: RecordingNotifier
  let now = at
  let lists: LandingLists
  let store: PrismaLandingListsStore

  async function publish(name: string, settings: Partial<BotConfiguration> = {}, userId = ANN): Promise<string> {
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
      data: { botId: id, published: true, publishedAt: at, review: 'none', createdAt: at, updatedAt: at }
    })
    await seedSnapshot(database, id, { at })
    return id
  }

  /** The list of a language as the admin reads it. */
  const read = async (language: SiteLanguage): Promise<{ version: number; ids: string[] }> => {
    const list = (await lists.state()).lists.find((one) => one.language === language)
    return { version: list?.version ?? 0, ids: list?.bots.map(({ botId }) => botId) ?? [] }
  }
  /** Saves the list of a language as the admin read it. */
  const save = async (language: SiteLanguage, ids: readonly string[]): ReturnType<LandingLists['save']> =>
    lists.save(language, { version: (await read(language)).version, bots: [...ids] })
  const numbers = (shown: number, reserve: number): ReturnType<LandingLists['saveSettings']> =>
    lists.saveSettings({ shown, reserve })
  /** What visitors of a language see, as names. */
  const seen = async (language: SiteLanguage): Promise<string[]> => {
    const ids = await new PrismaLibraryListStore(database).landing(language)
    const names = await database.bot.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    return ids.map((id) => names.find((one) => one.id === id)?.name ?? '?')
  }
  const marks = async (language: SiteLanguage): Promise<string[]> => {
    const state = await lists.state()
    return landingMarksOf(state.lists.find((one) => one.language === language)?.bots ?? [], state.settings)
  }
  const told = (): string[] => notifier.told.map(({ kind }) => kind)

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_landing_lists')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
  })

  beforeEach(async () => {
    await database.botProfile.deleteMany()
    await database.botLandingList.deleteMany()
    await database.botLandingSettings.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    for (const [id, name] of [
      [ANN, 'Ann'],
      [BOB, 'Bob']
    ] as const) {
      await createUser(database, id, at)
      await database.user.update({ where: { id }, data: { name } })
    }
    notifier = new RecordingNotifier()
    now = at
    const admin = new LibraryAdmin(
      new PrismaLibraryAdminStore(database),
      new PrismaLibraryCounts(database),
      notifier,
      { now: () => now },
      NO_PREVIEW,
      NO_IMAGES,
      NO_LOG
    )
    store = new PrismaLandingListsStore(database)
    lists = new LandingLists(store, admin, { now: () => now }, NO_LOG)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('holds the six languages empty at first, with six bots shown and none in reserve', async () => {
    const state = await lists.state()

    expect(state.settings).toEqual({ shown: 6, reserve: 0 })
    expect(state.lists.map(({ language, version, bots: listed }) => [language, version, listed.length])).toEqual(
      ['uk', 'en', 'ru', 'fr', 'de', 'pl'].map((language) => [language, 0, 0])
    )
  })

  it('saves a list whole, in its order, and changes that language alone', async () => {
    const [a, b, c] = [await publish('A'), await publish('B'), await publish('C')]

    expect(await save('uk', [c, a, b])).toMatchObject({ ok: true })
    expect((await read('uk')).ids).toEqual([c, a, b])
    expect(await seen('uk')).toEqual(['C', 'A', 'B'])

    // A move, and a bot taken out, are saves of the whole list
    await save('uk', [a, c, b])
    await save('uk', [a, b])
    expect((await read('uk')).ids).toEqual([a, b])
    expect((await read('en')).ids).toEqual([])
    expect((await read('uk')).version).toBe(3)
  })

  describe('a full list', () => {
    it('takes no bot when it holds as many as the two numbers say, and the API says so', async () => {
      const six: string[] = []
      for (const name of ['A', 'B', 'C', 'D', 'E', 'F']) six.push(await publish(name))
      await save('uk', six)
      const seventh = await publish('G')

      expect(await save('uk', [...six, seventh])).toEqual({ ok: false, error: 'full' })
      expect((await read('uk')).ids).toEqual(six)

      // One taken out makes room; the same bot may also be moved or taken out of a full list
      await save('uk', six.slice(1))
      expect(await save('uk', [...six.slice(1), seventh])).toMatchObject({ ok: true })
      expect(await save('uk', [seventh, ...six.slice(1, 3)])).toMatchObject({ ok: true })
    })

    it('counts the places of the two numbers together', async () => {
      await numbers(2, 1)
      const [a, b, c, d] = [await publish('A'), await publish('B'), await publish('C'), await publish('D')]

      expect(await save('uk', [a, b, c])).toMatchObject({ ok: true })
      expect(await save('uk', [a, b, c, d])).toEqual({ ok: false, error: 'full' })
    })
  })

  describe('the two numbers', () => {
    it('hold for the API, in their ranges', async () => {
      expect((await numbers(12, 12)).settings).toEqual({ shown: 12, reserve: 12 })
      expect((await numbers(1, 0)).settings).toEqual({ shown: 1, reserve: 0 })
      expect((await lists.state()).settings).toEqual({ shown: 1, reserve: 0 })
    })

    it('take nothing out when lowered: the bots past them stay, marked not shown, and none is added until the list is within its size', async () => {
      await numbers(3, 1)
      const [a, b, c, d, e] = [
        await publish('A'),
        await publish('B'),
        await publish('C'),
        await publish('D'),
        await publish('E')
      ]
      await save('uk', [a, b, c, d])
      expect(await marks('uk')).toEqual([
        LANDING_MARK.Shown,
        LANDING_MARK.Shown,
        LANDING_MARK.Shown,
        LANDING_MARK.Reserve
      ])

      await numbers(1, 1)

      expect((await read('uk')).ids).toEqual([a, b, c, d])
      expect(await marks('uk')).toEqual([
        LANDING_MARK.Shown,
        LANDING_MARK.Reserve,
        LANDING_MARK.NotShown,
        LANDING_MARK.NotShown
      ])
      expect(await seen('uk')).toEqual(['A'])
      expect(await save('uk', [a, b, c, d, e])).toEqual({ ok: false, error: 'full' })
      // Taking out one of them, one that is still past the numbers, adds none: a bot is added only into room
      expect(await save('uk', [a, b, c, e])).toEqual({ ok: false, error: 'full' })
      await save('uk', [a, b])
      expect(await save('uk', [a, b, e])).toEqual({ ok: false, error: 'full' })
      await save('uk', [a])
      expect(await save('uk', [a, e])).toMatchObject({ ok: true })

      // Raised, the numbers show the bots that were past them, and make room
      await numbers(6, 0)
      expect(await seen('uk')).toEqual(['A', 'E'])
    })
  })

  describe('a bot that stops being public', () => {
    it('keeps its place, marked not public now, is skipped, and shows in its place when it is public again', async () => {
      const [a, b, c] = [await publish('A'), await publish('B'), await publish('C')]
      await save('uk', [a, b, c])
      await database.botProfile.update({ where: { botId: b }, data: { blockedAt: at, blockedReason: 'Spam' } })

      expect((await read('uk')).ids).toEqual([a, b, c])
      expect(await marks('uk')).toEqual([LANDING_MARK.Shown, LANDING_MARK.NotPublic, LANDING_MARK.Shown])
      expect(await seen('uk')).toEqual(['A', 'C'])

      await database.botProfile.update({ where: { botId: b }, data: { blockedAt: null, blockedReason: null } })
      expect(await seen('uk')).toEqual(['A', 'B', 'C'])
    })

    it('leaves a visitor one bot fewer with no reserve, and shows the next one by itself with a reserve', async () => {
      const [a, b, c] = [await publish('A'), await publish('B'), await publish('C')]
      await numbers(2, 0)
      await save('uk', [a, b])
      await database.botProfile.update({ where: { botId: a }, data: { published: false } })
      expect(await seen('uk')).toEqual(['B'])

      await database.botProfile.update({ where: { botId: a }, data: { published: true } })
      await numbers(2, 1)
      await save('uk', [a, b, c])
      expect(await marks('uk')).toEqual([LANDING_MARK.Shown, LANDING_MARK.Shown, LANDING_MARK.Reserve])
      await database.botProfile.update({ where: { botId: a }, data: { published: false } })
      expect(await seen('uk')).toEqual(['B', 'C'])
      expect(await marks('uk')).toEqual([LANDING_MARK.NotPublic, LANDING_MARK.Shown, LANDING_MARK.Shown])
      await database.botProfile.update({ where: { botId: a }, data: { published: true } })
      expect(await seen('uk')).toEqual(['A', 'B'])
    })

    it('cannot be added, and a bot that is deleted leaves every list', async () => {
      const [a, b] = [await publish('A'), await publish('B')]
      await database.botProfile.update({ where: { botId: b }, data: { review: 'waiting' } })

      expect(await save('uk', [a, b])).toEqual({ ok: false, error: 'not-public' })
      expect(await save('uk', [a, randomUUID()])).toEqual({ ok: false, error: 'not-public' })

      await save('uk', [a])
      await save('en', [a])
      await database.bot.update({ where: { id: a }, data: { deletedAt: at } })
      expect((await read('uk')).ids).toEqual([])
      expect((await read('en')).ids).toEqual([])
      expect(await seen('uk')).toEqual([])
    })
  })

  describe('the order given to all the languages', () => {
    it('puts the bots that two lists share first, in the order given, then the others in the order they had, and adds and takes out none', async () => {
      // Their own language is Russian, so that no list of the four is grown by the choice of a bot for the first time
      const [a, b, c, d, e] = [
        await publish('A', { language: 'ru' }),
        await publish('B', { language: 'ru' }),
        await publish('C', { language: 'ru' }),
        await publish('D', { language: 'ru' }),
        await publish('E', { language: 'ru' })
      ]
      await save('uk', [c, a, b])
      await save('en', [d, a, e, c])
      await save('fr', [])
      await save('pl', [b])
      const before = (await read('en')).version

      const copied = await lists.copyOrder('uk', { version: (await read('uk')).version })

      expect(copied.ok).toBe(true)
      expect((await read('en')).ids).toEqual([c, a, d, e])
      expect((await read('fr')).ids).toEqual([])
      expect((await read('pl')).ids).toEqual([b])
      expect((await read('uk')).ids).toEqual([c, a, b])
      expect((await read('en')).version).toBe(before + 1)
      // A list whose order is the one given is not saved again
      const { version } = await read('uk')
      const unchanged = (await read('pl')).version
      await lists.copyOrder('uk', { version })
      expect((await read('pl')).version).toBe(unchanged)
    })

    it('is refused for a list that another admin changed since it was read', async () => {
      const a = await publish('A')
      const { version } = await read('uk')
      await save('uk', [a])

      expect(await lists.copyOrder('uk', { version })).toEqual({ ok: false, error: 'stale' })
    })
  })

  describe('two admins at once', () => {
    it('tell the second that the list changed, and leave the first admin’s list as it was saved', async () => {
      const [a, b, c] = [await publish('A'), await publish('B'), await publish('C')]
      const { version } = await read('uk')

      const first = await lists.save('uk', { version, bots: [a, b] })
      const second = await lists.save('uk', { version, bots: [c] })

      expect(first).toMatchObject({ ok: true })
      expect(second).toEqual({ ok: false, error: 'stale' })
      expect((await read('uk')).ids).toEqual([a, b])
    })

    it('lose nothing silently when two saves of different lists meet: each is saved, or told that the list changed', async () => {
      const [a, b] = [await publish('A', { language: 'ru' }), await publish('B', { language: 'ru' })]
      const [uk, en] = [await read('uk'), await read('en')]

      const [first, second] = await Promise.all([
        lists.save('uk', { version: uk.version, bots: [a] }),
        lists.save('en', { version: en.version, bots: [b] })
      ])

      // Neither list's version was touched by the other save, so both are saved, and the Russian list holds both bots chosen for the first time
      expect([first.ok, second.ok]).toEqual([true, true])
      expect((await read('uk')).ids).toEqual([a])
      expect((await read('en')).ids).toEqual([b])
      expect((await read('ru')).ids.sort()).toEqual([a, b].sort())
    })

    it('are told apart by the version even when the second sends the very list that stands', async () => {
      const a = await publish('A')
      const { version } = await read('uk')
      await lists.save('uk', { version, bots: [a] })

      expect(await lists.save('uk', { version, bots: [a] })).toEqual({ ok: false, error: 'stale' })
    })
  })

  describe('a bot chosen for the first time', () => {
    it('is put at the end of the list of its own language too, when that list has room', async () => {
      const english = await publish('English', { language: 'en' })
      const ukrainian = await publish('Ukrainian', { language: 'uk' })

      await save('pl', [english])

      expect((await read('pl')).ids).toEqual([english])
      expect((await read('en')).ids).toEqual([english])
      // A bot that stands in a list already is no first choice: another language gets it only by an admin
      await save('de', [english])
      expect((await read('uk')).ids).toEqual([])
      await save('uk', [ukrainian])
      expect((await read('en')).ids).toEqual([english])
    })

    it('stays out of any list of its own when its language is none that the website has', async () => {
      const odd = await publish('Odd')
      await database.botSnapshot.updateMany({ where: { botId: odd }, data: { language: 'xx' } })

      await save('pl', [odd])

      expect((await read('pl')).ids).toEqual([odd])
      expect((await read('uk')).ids).toEqual([])
    })

    it('stays out of its own language’s list when that list is full', async () => {
      await numbers(1, 0)
      const [taken, english] = [
        await publish('Taken', { language: 'en' }),
        await publish('English', { language: 'en' })
      ]
      await save('en', [taken])

      await save('pl', [english])

      expect((await read('pl')).ids).toEqual([english])
      expect((await read('en')).ids).toEqual([taken])
    })
  })

  describe('what a save answers', () => {
    it('is the lists as the save itself left them, with every language that it wrote, and the copy names the lists it changed', async () => {
      const english = await publish('English', { language: 'en' })
      const [a, b] = [await publish('A', { language: 'ru' }), await publish('B', { language: 'ru' })]

      const saved = await lists.save('pl', { version: 0, bots: [english] })

      expect(saved).toMatchObject({ ok: true, value: { written: ['pl', 'en'] } })
      expect(saved.ok && saved.value.state.lists.find(({ language }) => language === 'en')?.bots).toHaveLength(1)
      await save('uk', [a, b])
      await save('de', [b, a])
      const copied = await lists.copyOrder('uk', { version: (await read('uk')).version })
      expect(copied).toMatchObject({ ok: true, value: { written: ['de'] } })
    })

    it('is saved even when the notice to an author fails, which is logged', async () => {
      const warned: unknown[] = []
      const failing = new LandingLists(
        store,
        { tellOfLanding: () => Promise.reject(new Error('down')) },
        { now: () => now },
        { warn: (...arguments_: unknown[]) => warned.push(arguments_) }
      )
      const a = await publish('A')

      expect(await failing.save('uk', { version: 0, bots: [a] })).toMatchObject({ ok: true })
      expect((await read('uk')).ids).toEqual([a])
      expect(warned).toHaveLength(1)
    })
  })

  describe('the notice to the author', () => {
    it('is sent once, when the bot gets its first place in any language, and by the rules of the notice of today', async () => {
      const a = await publish('News', { language: 'uk' })

      await save('uk', [a])
      expect(notifier.told).toEqual([
        { userId: ANN, kind: NOTIFICATION_KIND.BotLibraryOnLanding, params: { botName: 'News', botId: a } }
      ])

      // Another language, a move, and a place taken away and given again within a day tell no one
      await save('en', [a])
      await save('uk', [])
      await save('uk', [a])
      expect(told()).toHaveLength(1)

      // After the day, a place that was none and is given again is told again
      await save('uk', [])
      await save('en', [])
      now = day(21, 11)
      await save('en', [a])
      expect(told()).toHaveLength(2)
    })

    it('tells the author of a bot that was chosen with others once for each, and no one for a bot that is not chosen', async () => {
      const [a, b] = [await publish('News'), await publish('Prices', {}, BOB)]
      await publish('Not chosen')

      await save('uk', [a, b])

      expect(notifier.told.map(({ userId }) => userId).sort()).toEqual([ANN, BOB].sort())
    })
  })

  describe('the migration', () => {
    const migration = readFileSync(
      fileURLToPath(new URL('../../prisma/migrations/20270105100000_landing_lists/migration.sql', import.meta.url)),
      'utf8'
    )
    /** What the migration does to the places that exist: its statements after the tables are made. */
    const copyPlaces = async (): Promise<void> => {
      const copying = migration.slice(migration.indexOf('INSERT INTO "bot_landing_lists"'))
      for (const statement of copying.split(/;\s*\n/).filter((part) => part.trim() !== '')) {
        await database.$executeRawUnsafe(statement)
      }
    }

    it('puts a place that exists in the list of the bot’s own language, by the order of the places, the newest first among equals', async () => {
      const [first, second, tie, english, none] = [
        await publish('First', { language: 'uk' }),
        await publish('Second', { language: 'uk' }),
        await publish('Tie', { language: 'uk' }),
        await publish('English', { language: 'en' }),
        await publish('No place', { language: 'uk' })
      ]
      await database.botProfile.update({ where: { botId: first }, data: { landingOrder: 1 } })
      await database.botProfile.update({ where: { botId: second }, data: { landingOrder: 5, publishedAt: day(1) } })
      await database.botProfile.update({ where: { botId: tie }, data: { landingOrder: 5, publishedAt: day(2) } })
      await database.botProfile.update({ where: { botId: english }, data: { landingOrder: 9 } })

      await copyPlaces()

      expect((await read('uk')).ids).toEqual([first, tie, second])
      expect((await read('en')).ids).toEqual([english])
      expect((await read('uk')).ids).not.toContain(none)
      expect((await read('uk')).version).toBe(1)
      expect((await read('pl')).version).toBe(0)
    })

    it('puts a bot with no public snapshot in the Ukrainian list, and makes none with no place', async () => {
      const lone = await publish('Lone')
      await database.botSnapshot.deleteMany({ where: { botId: lone } })
      await database.botProfile.update({ where: { botId: lone }, data: { landingOrder: 1 } })
      await copyPlaces()
      expect((await read('uk')).ids).toEqual([lone])
      expect(await database.botLandingBot.count()).toBe(1)

      await database.botLandingList.deleteMany()
      await database.botProfile.update({ where: { botId: lone }, data: { landingOrder: null } })
      await copyPlaces()
      expect(await database.botLandingBot.count()).toBe(0)
      expect(await database.botLandingList.count()).toBe(0)
    })
  })
})
