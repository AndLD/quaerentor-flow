import { randomUUID } from 'node:crypto'
import {
  type CreateBot,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  STARTER_REFUSAL,
  STARTER_SET_MAX,
  VERSION_AUTHOR
} from '@quaerentor/contracts'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { usersChoosing } from '../../src/library/infrastructure/users-choosing.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import {
  readStarterSets,
  saveStarterOrder,
  saveStarterSource,
  searchStarterSources,
  STARTER_NOT_FOUND,
  storedNewBotSearch,
  storedStarterSet
} from '../../src/service-defaults/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BEN = '00000000-0000-4000-8000-00000000000b'
const CAL = '00000000-0000-4000-8000-00000000000c'
const at = new Date('2026-12-31T10:00:00Z')

const bare = (): CreateBot['configuration'] => {
  const named = Object.fromEntries(
    Object.entries(ownerConfiguration).filter(([key]) => key !== 'schedule' && key !== 'language')
  ) as Omit<typeof ownerConfiguration, 'schedule' | 'language'>
  return {
    ...named,
    topics: ownerConfiguration.topics.slice(0, 2).map((topic) => ({ ...topic, fixedItems: [] })),
    retention: { enabled: false, days: 14 },
    sources: { ...ownerConfiguration.sources, sources: [] }
  }
}

describe('the starter sets of sources in the store (28.9)', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: Bots

  const entry = async (
    kind: string,
    address: string,
    visibility: string = LIBRARY_VISIBILITY.Approved,
    feedState: string | null = kind === LIBRARY_KIND.Feed ? FEED_STATE.Answering : null
  ): Promise<string> => {
    const { id } = await database.libraryEntry.create({
      data: {
        id: randomUUID(),
        kind,
        address,
        name: `Name of ${address}`,
        visibility,
        feedState,
        createdAt: at,
        updatedAt: at
      }
    })
    return id
  }

  const orderOf = async (language: string): Promise<string[]> =>
    (await storedStarterSet(database)(language as 'uk')).map(({ id }) => id)

  beforeAll(async () => {
    const test = await createTestDatabase('starter_sets')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    for (const id of [ANN, BEN, CAL]) await createUser(database, id, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    await database.starterSetEntry.deleteMany()
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(new InMemoryJobQueue()),
      { now: () => at },
      randomUUID,
      largeLimits(),
      undefined,
      undefined,
      storedNewBotSearch(database),
      storedStarterSet(database)
    )
  })

  describe('the sets', () => {
    it('are empty before an admin fills them, in every language that is offered', async () => {
      const sets = await readStarterSets(database)

      expect(sets.map(({ language }) => language)).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
      expect(sets.every(({ entries }) => entries.length === 0)).toBe(true)
      expect(await orderOf('uk')).toEqual([])
    })

    it('hold a source in several sets, set in one place by its languages, each new set at its end', async () => {
      const bbc = await entry(LIBRARY_KIND.Feed, 'https://feeds.bbci.co.uk/ukrainian/rss.xml')
      const dw = await entry(LIBRARY_KIND.Feed, 'https://rss.dw.com/rdf/rss-ukr-all')

      expect((await saveStarterSource(database, bbc, ['uk', 'ru'], at)).ok).toBe(true)
      expect((await saveStarterSource(database, dw, ['uk'], at)).ok).toBe(true)
      expect(await orderOf('uk')).toEqual([bbc, dw])
      expect(await orderOf('ru')).toEqual([bbc])

      expect((await saveStarterSource(database, bbc, ['ru', 'de'], at)).ok).toBe(true)
      expect(await orderOf('uk')).toEqual([dw])
      expect(await orderOf('de')).toEqual([bbc])
    })

    it('are put in a new order, with the sources that are left out taken out and none added', async () => {
      const [a, b, c] = [
        await entry(LIBRARY_KIND.Outlet, 'a.example'),
        await entry(LIBRARY_KIND.Outlet, 'b.example'),
        await entry(LIBRARY_KIND.Outlet, 'c.example')
      ] as [string, string, string]
      for (const id of [a, b, c]) await saveStarterSource(database, id, ['en'], at)
      const other = await entry(LIBRARY_KIND.Outlet, 'd.example')

      expect((await saveStarterOrder(database, 'en', [c, a])).ok).toBe(true)
      expect(await orderOf('en')).toEqual([c, a])
      expect(await saveStarterOrder(database, 'en', [a, other])).toEqual({ ok: false, error: STARTER_REFUSAL.Changed })
      expect(await saveStarterOrder(database, 'en', [a, a])).toEqual({ ok: false, error: STARTER_REFUSAL.Changed })
      expect(await orderOf('en')).toEqual([c, a])
    })

    it('hold up to the most in a language, and refuse a source that would pass it, leaving every set as it was', async () => {
      const ids: string[] = []
      for (let n = 0; n < STARTER_SET_MAX; n += 1) {
        const id = await entry(LIBRARY_KIND.Outlet, `site${String(n)}.example`)
        ids.push(id)
        expect((await saveStarterSource(database, id, ['pl'], at)).ok).toBe(true)
      }
      const more = await entry(LIBRARY_KIND.Outlet, 'one-more.example')
      expect((await saveStarterSource(database, more, ['uk'], at)).ok).toBe(true)

      expect(await saveStarterSource(database, more, ['uk', 'pl'], at)).toEqual({
        ok: false,
        error: STARTER_REFUSAL.Full
      })

      expect(await orderOf('pl')).toEqual(ids)
      expect(await orderOf('uk')).toEqual([more])
    })

    it('take only an entry that an admin approved, and a feed that answers', async () => {
      const waiting = await entry(LIBRARY_KIND.Outlet, 'waiting.example', LIBRARY_VISIBILITY.Pending)
      const rejected = await entry(LIBRARY_KIND.Outlet, 'rejected.example', LIBRARY_VISIBILITY.Rejected)
      const mine = await entry(LIBRARY_KIND.Outlet, 'mine.example', LIBRARY_VISIBILITY.Private)
      const dead = await entry(
        LIBRARY_KIND.Feed,
        'https://dead.example/rss.xml',
        LIBRARY_VISIBILITY.Approved,
        FEED_STATE.Dead
      )

      for (const id of [waiting, rejected, dead]) {
        expect(await saveStarterSource(database, id, ['uk'], at)).toEqual({
          ok: false,
          error: STARTER_REFUSAL.NotGiven
        })
      }
      expect(await saveStarterSource(database, mine, ['uk'], at)).toEqual({ ok: false, error: STARTER_NOT_FOUND })
      expect(await saveStarterSource(database, randomUUID(), ['uk'], at)).toEqual({
        ok: false,
        error: STARTER_NOT_FOUND
      })
      expect(await orderOf('uk')).toEqual([])
    })

    it('give none of a source that was rejected or stopped answering since, and give it again when it is approved or answers again', async () => {
      const outlet = await entry(LIBRARY_KIND.Outlet, 'outlet.example')
      const feed = await entry(LIBRARY_KIND.Feed, 'https://feed.example/rss.xml')
      await saveStarterSource(database, outlet, ['uk'], at)
      await saveStarterSource(database, feed, ['uk'], at)
      expect(await orderOf('uk')).toEqual([outlet, feed])

      await database.libraryEntry.update({ where: { id: outlet }, data: { visibility: LIBRARY_VISIBILITY.Rejected } })
      await database.libraryEntry.update({ where: { id: feed }, data: { feedState: FEED_STATE.Dead } })
      expect(await orderOf('uk')).toEqual([])
      const listed = (await readStarterSets(database)).find(({ language }) => language === 'uk')
      expect(listed?.entries.map(({ id, given }) => [id, given])).toEqual([
        [outlet, false],
        [feed, false]
      ])

      await database.libraryEntry.update({ where: { id: outlet }, data: { visibility: LIBRARY_VISIBILITY.Approved } })
      await database.libraryEntry.update({ where: { id: feed }, data: { feedState: FEED_STATE.Answering } })
      expect(await orderOf('uk')).toEqual([outlet, feed])
    })

    it('are searched among the sources that may be added, by the address or the name and the kind, with the sets each stands in', async () => {
      const bbc = await entry(LIBRARY_KIND.Feed, 'https://feeds.bbci.co.uk/ukrainian/rss.xml')
      await entry(LIBRARY_KIND.Outlet, 'bbc.com')
      await entry(LIBRARY_KIND.Outlet, 'waiting-bbc.example', LIBRARY_VISIBILITY.Pending)
      await saveStarterSource(database, bbc, ['uk', 'de'], at)

      const found = await searchStarterSources(database, { search: 'BBC' })

      expect(found.map(({ address, languages }) => [address, languages])).toEqual([
        ['bbc.com', []],
        ['https://feeds.bbci.co.uk/ukrainian/rss.xml', ['de', 'uk']]
      ])
      expect(
        (await searchStarterSources(database, { search: 'bbc', kind: LIBRARY_KIND.Feed })).map(({ id }) => id)
      ).toEqual([bbc])
    })
  })

  describe('a new bot', () => {
    const idOf = async (user: string): Promise<string> => {
      const made = await bots.create({ id: user } as never, {
        name: 'News',
        configuration: { ...bare(), language: 'uk' }
      })
      if (!made.ok) throw new Error('the bot is allowed')
      return made.value.id
    }

    it('starts as before with every set empty: no source of feeds and no use of the library', async () => {
      const id = await idOf(ANN)

      expect(await database.libraryUse.count({ where: { botId: id } })).toBe(0)
      const bot = await database.botVersion.findFirstOrThrow({ where: { botId: id } })
      expect(JSON.stringify(bot.configuration)).not.toContain('"rss"')
    })

    it('is given the feeds in its configuration and the sites in its set, each marked as given at the start, in its first version', async () => {
      const bbc = await entry(LIBRARY_KIND.Feed, 'https://feeds.bbci.co.uk/ukrainian/rss.xml')
      const dw = await entry(LIBRARY_KIND.Outlet, 'dw.com')
      await saveStarterSource(database, bbc, ['uk'], at)
      await saveStarterSource(database, dw, ['uk', 'en'], at)

      const id = await idOf(ANN)

      const uses = await database.libraryUse.findMany({ where: { botId: id }, orderBy: { entryId: 'asc' } })
      expect(uses.map(({ entryId, starter }) => [entryId, starter]).sort()).toEqual(
        [
          [bbc, true],
          [dw, true]
        ].sort()
      )
      const first = await database.botVersion.findUniqueOrThrow({ where: { botId_version: { botId: id, version: 1 } } })
      expect(first.configuration).toMatchObject({
        sources: {
          sources: [
            { id: 'google-news' },
            { id: 'bing-news' },
            {
              id: 'rss',
              enabled: true,
              feeds: [{ domain: 'feeds.bbci.co.uk', url: 'https://feeds.bbci.co.uk/ukrainian/rss.xml' }]
            }
          ]
        }
      })
      expect(first.sources).toEqual([{ kind: 'outlet', address: 'dw.com', private: false }])
      const english = await bots.create({ id: BEN } as never, {
        name: 'En',
        configuration: { ...bare(), language: 'en' }
      })
      expect(english.ok && (await database.libraryUse.count({ where: { botId: english.value.id } }))).toBe(1)
    })

    it('leaves a bot that exists as it was when a set changes, and gives a rejected source to none', async () => {
      const id = await idOf(ANN)
      const dw = await entry(LIBRARY_KIND.Outlet, 'dw.com')
      await saveStarterSource(database, dw, ['uk'], at)
      expect(await database.libraryUse.count({ where: { botId: id } })).toBe(0)

      await database.libraryEntry.update({ where: { id: dw }, data: { visibility: LIBRARY_VISIBILITY.Rejected } })
      const next = await idOf(BEN)

      expect(await database.libraryUse.count({ where: { botId: next } })).toBe(0)
    })

    it('has its starter sources counted as no choice of its user, so three of them do not make a source suggested', async () => {
      const dw = await entry(LIBRARY_KIND.Outlet, 'dw.com')
      await saveStarterSource(database, dw, ['uk'], at)

      for (const user of [ANN, BEN, CAL]) await idOf(user)

      expect(await database.libraryUse.count({ where: { entryId: dw, starter: true } })).toBe(3)
      expect((await usersChoosing(database, [dw])).get(dw)).toBeUndefined()
      expect((await new PrismaLibraryRepository(database).get(dw))?.usersChosen).toBe(0)
    })

    it('counts a source that its user chose themselves, and one that they took off and chose again', async () => {
      const dw = await entry(LIBRARY_KIND.Outlet, 'dw.com')
      await saveStarterSource(database, dw, ['uk'], at)
      const id = await idOf(ANN)

      await bots.changeSources(id, VERSION_AUTHOR.User, { remove: [dw] })
      expect(await database.libraryUse.count({ where: { botId: id } })).toBe(0)
      await bots.changeSources(id, VERSION_AUTHOR.User, { add: [{ entryId: dw }] })

      expect(await database.libraryUse.findMany({ where: { botId: id }, select: { starter: true } })).toEqual([
        { starter: false }
      ])
      expect((await usersChoosing(database, [dw])).get(dw)).toBe(1)
    })

    it('is made all the same when a source of the set is gone since the set was read', async () => {
      const dw = await entry(LIBRARY_KIND.Outlet, 'dw.com')
      await saveStarterSource(database, dw, ['uk'], at)
      const racing = new Bots(
        new PrismaBotRepository(database),
        new BotSchedules(new InMemoryJobQueue()),
        { now: () => at },
        randomUUID,
        largeLimits(),
        undefined,
        undefined,
        storedNewBotSearch(database),
        async (language) => {
          const set = await storedStarterSet(database)(language)
          await database.libraryEntry.delete({ where: { id: dw } })
          return set
        }
      )

      const made = await racing.create({ id: ANN } as never, {
        name: 'News',
        configuration: { ...bare(), language: 'uk' }
      })

      expect(made.ok).toBe(true)
    })
  })
})
