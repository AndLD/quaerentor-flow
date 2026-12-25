import { randomUUID } from 'node:crypto'
import { VERSION_AUTHOR, type VersionAuthor } from '@quaerentor/contracts'
import { PrismaBotImageStore } from '../../src/bot-images/infrastructure/prisma-bot-image-store.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaBotDraftRepository } from '../../src/bots/infrastructure/prisma-bot-draft-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

// The versions of a bot (I-202), in the store: who made each, what it changed, the sources that stand beside the settings, and the changes that make none.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-25T10:00:00Z')
const later = new Date('2026-12-25T11:00:00Z')

const bot = (): StoredBot => ({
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
})

describe('the versions of a bot', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository

  /** The versions of the bot as the store keeps them, each with who made it and what it changed. */
  const versions = async (): Promise<{ version: number; author: string; changes: string[] }[]> =>
    database.botVersion.findMany({
      where: { botId: BOT },
      orderBy: { version: 'asc' },
      select: { version: true, author: true, changes: true }
    })

  /** A site (or a feed) of the library that the bot uses; `run` is the run that found it. */
  async function use(
    kind: string,
    address: string,
    change: { run?: string; private?: boolean; visibility?: string } = {}
  ): Promise<string> {
    const entry = await database.libraryEntry.create({
      data: {
        id: randomUUID(),
        kind,
        address,
        name: address,
        visibility: change.visibility ?? 'approved',
        createdAt: at,
        updatedAt: at
      }
    })
    await database.libraryUse.create({
      data: {
        botId: BOT,
        entryId: entry.id,
        found: change.run !== undefined,
        foundByRun: change.run ?? null,
        private: change.private ?? false,
        createdAt: at
      }
    })
    return entry.id
  }

  const record = (author: VersionAuthor = VERSION_AUTHOR.User, into?: 'first' | 'newest'): Promise<boolean> =>
    bots.recordSources(BOT, { author, at: later, ...(into && { into }) })

  beforeAll(async () => {
    const test = await createTestDatabase('bot_versions')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, at)
  })

  beforeEach(async () => {
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    bots = new PrismaBotRepository(database)
    await bots.create(bot(), 10)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('that settings make', () => {
    it('are the user’s, with what they changed, and a save of what the bot has makes none', async () => {
      const changed = { ...ownerConfiguration, itemLimit: 7 }

      const saved = await bots.saveVersion(ANN, BOT, { version: 1, configuration: changed, at: later })
      const same = await bots.saveVersion(ANN, BOT, { version: 2, name: 'News', configuration: changed, at: later })

      expect(saved).toMatchObject({ version: 2, configuration: changed })
      expect(same).toMatchObject({ version: 2, configuration: changed })
      expect(await versions()).toEqual([
        { version: 1, author: 'user', changes: [] },
        { version: 2, author: 'user', changes: ['settings'] }
      ])
    })

    it('are an admin’s, marked so, when an admin saves in the user’s name', async () => {
      await bots.saveVersion(ANN, BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, itemLimit: 7 },
        at: later,
        author: VERSION_AUTHOR.Admin
      })

      expect(await versions()).toEqual([
        { version: 1, author: 'user', changes: [] },
        { version: 2, author: 'admin', changes: ['settings'] }
      ])
    })

    it('are made by a channel added or taken away, and by a feed, as by any other setting; a new name is one too', async () => {
      const [destination] = ownerConfiguration.destinations
      if (destination === undefined) throw new Error('the owner’s configuration has a channel')
      const without = { ...ownerConfiguration, destinations: [] }
      await bots.saveVersion(ANN, BOT, { version: 1, configuration: without, at: later })
      await bots.saveVersion(ANN, BOT, { version: 2, configuration: ownerConfiguration, at: later })
      await bots.saveVersion(ANN, BOT, {
        version: 3,
        configuration: {
          ...ownerConfiguration,
          destinations: [{ ...destination, template: { ...destination.template } }]
        },
        name: 'News of the day',
        at: later
      })

      expect((await versions()).map(({ changes }) => changes)).toEqual([[], ['settings'], ['settings'], ['name']])
    })

    it('are none for a rename to the same name, and one with the settings it had for a new name', async () => {
      expect(await bots.rename(ANN, BOT, 'News', later)).toMatchObject({ version: 1 })
      expect(await bots.rename(ANN, BOT, 'Daily', later)).toMatchObject({ name: 'Daily', version: 2 })

      expect(await versions()).toEqual([
        { version: 1, author: 'user', changes: [] },
        { version: 2, author: 'user', changes: ['name'] }
      ])
      expect((await bots.configurationOf(BOT, 2))?.itemLimit).toBe(ownerConfiguration.itemLimit)
    })
  })

  describe('that sources make', () => {
    it('are the user’s for a site added by hand, taken away by hand, and for its mark "private" set and taken away', async () => {
      await use('domain', 'added.example')
      expect(await record()).toBe(true)
      const first = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 2 } }
      })
      await database.libraryUse.updateMany({ where: { botId: BOT }, data: { private: true } })
      await record()
      await database.libraryUse.updateMany({ where: { botId: BOT }, data: { private: false } })
      await record()
      await database.libraryUse.deleteMany({ where: { botId: BOT } })
      await record()

      expect(await versions()).toEqual([
        { version: 1, author: 'user', changes: [] },
        { version: 2, author: 'user', changes: ['sources'] },
        { version: 3, author: 'user', changes: ['sources'] },
        { version: 4, author: 'user', changes: ['sources'] },
        { version: 5, author: 'user', changes: ['sources'] }
      ])
      expect(first).toMatchObject({
        sources: [{ kind: 'domain', address: 'added.example', private: false }],
        sourcesChange: {
          added: [{ kind: 'domain', address: 'added.example', private: false, runId: null }],
          removed: []
        }
      })
      const marked = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 3 } }
      })
      expect(marked.sources).toEqual([{ kind: 'domain', address: 'added.example', private: true }])
      expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).version).toBe(5)
    })

    it('are none when the sources are the same, and a feed is in them only while the settings hold it and its user keeps it private', async () => {
      const feeds = [{ domain: 'news.example', url: 'https://news.example/rss' }]
      const withFeed = {
        ...ownerConfiguration,
        sources: {
          ...ownerConfiguration.sources,
          sources: [{ id: 'rss', kind: 'rss' as const, enabled: true, maxCandidates: 10, feeds }]
        }
      }
      await bots.saveVersion(ANN, BOT, { version: 1, configuration: withFeed, at: later })
      await use('feed', 'https://news.example/rss')
      // A feed that only a draft has, marked private there, is not the bot's yet
      await use('feed', 'https://draft.example/rss', { private: true })
      await use('domain', 'added.example')
      expect(await record()).toBe(true)
      expect(await record()).toBe(false)
      await database.libraryUse.updateMany({
        where: { entry: { address: 'https://news.example/rss' } },
        data: { private: true }
      })
      expect(await record()).toBe(true)

      const stored = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 4 } }
      })
      expect(stored.sources).toEqual([
        { kind: 'domain', address: 'added.example', private: false },
        { kind: 'feed', address: 'https://news.example/rss', private: true }
      ])
      expect((await versions()).length).toBe(4)
    })

    it('are private for a source whose entry is private, as for one whose use is marked, so that making it public again is a change', async () => {
      await use('domain', 'secret.example', { visibility: 'private' })
      await use('domain', 'marked.example', { private: true })
      await use('domain', 'open.example')

      await record()

      const stored = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 2 } }
      })
      expect(stored.sources).toEqual([
        { kind: 'domain', address: 'marked.example', private: true },
        { kind: 'domain', address: 'open.example', private: false },
        { kind: 'domain', address: 'secret.example', private: true }
      ])
    })

    it('are the user’s, not the service’s, when a call of a run meets a site that its user added and no run found', async () => {
      await use('domain', 'by-hand.example')
      await use('outlet', 'found.example', { run: randomUUID() })

      await record(VERSION_AUTHOR.Service)

      expect((await versions()).map(({ author }) => author)).toEqual(['user', 'user'])
    })

    it('are the service’s for a site that its runs found, one version for the sites of one run, naming the run', async () => {
      const run = randomUUID()
      await use('outlet', 'b.example', { run })
      await use('outlet', 'a.example', { run })

      expect(await record(VERSION_AUTHOR.Service)).toBe(true)

      expect(await versions()).toEqual([
        { version: 1, author: 'user', changes: [] },
        { version: 2, author: 'service', changes: ['sources'] }
      ])
      const made = await database.botVersion.findUniqueOrThrow({ where: { botId_version: { botId: BOT, version: 2 } } })
      expect(made.sources).toEqual([
        { kind: 'outlet', address: 'a.example', private: false },
        { kind: 'outlet', address: 'b.example', private: false }
      ])
      expect(made.sourcesChange).toEqual({
        added: [
          { kind: 'outlet', address: 'a.example', private: false, runId: run },
          { kind: 'outlet', address: 'b.example', private: false, runId: run }
        ],
        removed: []
      })
      // The cabinet names a run only while it is there: these runs were never made
      expect(await bots.automaticVersions(BOT, 10)).toEqual([
        {
          version: 2,
          at: later,
          change: {
            added: [
              { kind: 'outlet', address: 'a.example', private: false, runId: null },
              { kind: 'outlet', address: 'b.example', private: false, runId: null }
            ],
            removed: []
          }
        }
      ])
    })

    it('are the service’s for the sites that an erased run took away', async () => {
      const run = randomUUID()
      await use('outlet', 'found.example', { run })
      await record(VERSION_AUTHOR.Service)
      await database.libraryUse.deleteMany({ where: { botId: BOT } })

      expect(await record(VERSION_AUTHOR.Service)).toBe(true)

      const taken = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 3 } }
      })
      expect(taken).toMatchObject({
        author: 'service',
        sources: [],
        sourcesChange: { added: [], removed: [{ kind: 'outlet', address: 'found.example', private: false }] }
      })
    })

    it('are put into the first version of a copy that has no other, once', async () => {
      await use('domain', 'copied.example')

      expect(await record(VERSION_AUTHOR.User, 'first')).toBe(true)
      expect(await record(VERSION_AUTHOR.User, 'first')).toBe(false)

      expect(await versions()).toEqual([{ version: 1, author: 'user', changes: [] }])
      const first = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 1 } }
      })
      expect(first.sources).toEqual([{ kind: 'domain', address: 'copied.example', private: false }])
    })

    it('are none for a bot that is gone, and none when two runs end at once leave the same sources', async () => {
      const [first, second] = [randomUUID(), randomUUID()]
      await use('outlet', 'one.example', { run: first })
      await use('outlet', 'two.example', { run: second })

      const [one, two] = await Promise.all([record(VERSION_AUTHOR.Service), record(VERSION_AUTHOR.Service)])

      // Each of the two saw all of the sites that were written, so one made the version and the other had none to make
      expect([one, two].filter(Boolean)).toHaveLength(1)
      expect((await versions()).map(({ author }) => author)).toEqual(['user', 'service'])
      expect(await bots.recordSources(randomUUID(), { author: VERSION_AUTHOR.Service, at: later })).toBe(false)
    })

    it('are all there when the sites of two runs are written one after the other, whoever records first', async () => {
      const [first, second] = [randomUUID(), randomUUID()]
      await use('outlet', 'one.example', { run: first })
      await Promise.all([
        record(VERSION_AUTHOR.Service),
        use('outlet', 'two.example', { run: second }).then(() => record(VERSION_AUTHOR.Service))
      ])
      await record(VERSION_AUTHOR.Service)

      const newest = await database.botVersion.findFirstOrThrow({ where: { botId: BOT }, orderBy: { version: 'desc' } })
      expect(newest.sources).toEqual([
        { kind: 'outlet', address: 'one.example', private: false },
        { kind: 'outlet', address: 'two.example', private: false }
      ])
      const all = (await database.botVersion.findMany({ where: { botId: BOT, author: 'service' } })).flatMap(
        (version) => (version.sourcesChange as { added: { address: string; runId: string }[] }).added
      )
      expect(all.map(({ address, runId }) => [address, runId]).sort()).toEqual([
        ['one.example', first],
        ['two.example', second]
      ])
    })
  })

  describe('that the profile makes', () => {
    const profile = (): PrismaBotsLibraryStore => new PrismaBotsLibraryStore(database)
    const expected = { exists: false, published: false, review: 'none', waiting: null, public: null } as const

    it('are one for a new description or cover colour, none for the same, and none for a switch of the page', async () => {
      const store = profile()
      const first = await store.saveProfile(ANN, BOT, { description: 'About news' }, later, expected)
      const second = await store.saveProfile(ANN, BOT, { description: 'About news' }, later, {
        ...expected,
        exists: true
      })
      await store.saveProfile(ANN, BOT, { coverColor: 'blue' }, later, { ...expected, exists: true })
      await store.saveProfile(ANN, BOT, { anonymous: true, hideRuns: true }, later, { ...expected, exists: true })

      expect([first.outcome, second.outcome]).toEqual(['saved', 'saved'])
      expect(await versions()).toEqual([
        { version: 1, author: 'user', changes: [] },
        { version: 2, author: 'user', changes: ['profile'] },
        { version: 3, author: 'user', changes: ['profile'] }
      ])
    })

    it('are one for a new image and for a new cover, none for the same one, and the settings are copied', async () => {
      const images = new PrismaBotImageStore(database)

      await images.setKey(BOT, 'image', 'bots/a.png', later)
      await images.setKey(BOT, 'image', 'bots/a.png', later)
      await images.setKey(BOT, 'cover', 'bots/b.png', later)
      await images.setKey(BOT, 'cover', null, later)

      expect((await versions()).map(({ changes }) => changes)).toEqual([[], ['profile'], ['profile'], ['profile']])
      // What a run of the older version took is what the newer one holds: the settings are copied, and the sources are the same
      const same = await database.$queryRaw<{ same: boolean }[]>`
        select count(distinct v.configuration::text) = 1 and count(distinct v.sources::text) = 1 as same from bot_versions v where v.bot_id = ${BOT}::uuid`
      expect(same[0]?.same).toBe(true)
    })
  })

  describe('that the pictures make, at their edges', () => {
    it('are one for a picture taken away and one for a cover that takes the place of a colour, and none for a bot that is deleted', async () => {
      const images = new PrismaBotImageStore(database)
      const store = new PrismaBotsLibraryStore(database)
      await images.setKey(BOT, 'image', 'bots/a.png', later)
      await images.setKey(BOT, 'image', null, later)
      await store.saveProfile(ANN, BOT, { coverColor: 'blue' }, later, {
        exists: true,
        published: false,
        review: 'none',
        waiting: null,
        public: null
      })
      await images.setKey(BOT, 'cover', 'bots/b.png', later)
      const before = (await versions()).length
      await database.bot.update({ where: { id: BOT }, data: { deletedAt: later } })
      await images.setKey(BOT, 'cover', null, later)

      expect(before).toBe(5)
      expect((await versions()).length).toBe(before)
      // A cover taken away from a bot with none, a bot that is not there, and the pictures of a bot with no profile
      await images.setKey(BOT, 'cover', null, later)
      await images.setKey(randomUUID(), 'image', 'bots/c.png', later)
      expect(await images.clear(randomUUID(), later)).toEqual([])
      expect((await versions()).length).toBe(before)
    })
  })

  describe('that nobody makes', () => {
    it('are none for a draft saved and not published, a token, a pause or a resume', async () => {
      const drafts = new PrismaBotDraftRepository(database)
      const draft = await drafts.create(ANN, BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, itemLimit: 9 },
        at: later
      })
      await database.botSecret.create({
        data: {
          botId: BOT,
          destinationId: 'main',
          record: 'r',
          hint: '…aaaa',
          keyId: 'k',
          createdAt: at,
          updatedAt: at
        }
      })
      await database.botSecret.update({
        where: { botId_destinationId: { botId: BOT, destinationId: 'main' } },
        data: { record: 'new', hint: '…bbbb' }
      })
      await bots.setState(ANN, BOT, { state: 'paused', pauseReason: 'user', at: later })
      await bots.setState(ANN, BOT, { state: 'active', pauseReason: null, at: later })

      expect(typeof draft).toBe('object')
      expect(await versions()).toEqual([{ version: 1, author: 'user', changes: [] }])
    })
  })

  describe('and the saves that come after the service’s own', () => {
    it('hold over a version that only automatic versions have passed, and keep the sources that were found', async () => {
      await use('outlet', 'found.example', { run: randomUUID() })
      await record(VERSION_AUTHOR.Service)

      expect(await bots.onlyAutomaticSince(BOT, 1)).toBe(true)
      const saved = await bots.saveVersion(ANN, BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, itemLimit: 7 },
        at: later
      })

      expect(saved).toMatchObject({ version: 3 })
      const newest = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 3 } }
      })
      expect(newest).toMatchObject({
        author: 'user',
        changes: ['settings'],
        sources: [{ kind: 'outlet', address: 'found.example', private: false }]
      })
    })

    it('are refused over a version that a user’s version has passed, with an automatic one beside it', async () => {
      await bots.saveVersion(ANN, BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, itemLimit: 7 },
        at: later
      })
      await use('outlet', 'found.example', { run: randomUUID() })
      await record(VERSION_AUTHOR.Service)

      expect(await bots.onlyAutomaticSince(BOT, 1)).toBe(false)
      expect(await bots.onlyAutomaticSince(BOT, 2)).toBe(true)
      expect(await bots.onlyAutomaticSince(BOT, 3)).toBe(true)
      expect(await bots.onlyAutomaticSince(BOT, 4)).toBe(false)
      expect(
        await bots.saveVersion(ANN, BOT, {
          version: 1,
          configuration: { ...ownerConfiguration, itemLimit: 8 },
          at: later
        })
      ).toBe('stale-version')
    })

    it('leave a draft as it was, over the version that it was made over, and let a draft be made over it', async () => {
      const drafts = new PrismaBotDraftRepository(database)
      await use('outlet', 'found.example', { run: randomUUID() })
      await record(VERSION_AUTHOR.Service)

      const made = await drafts.create(ANN, BOT, { version: 1, configuration: ownerConfiguration, at: later })

      expect(made).toMatchObject({ baseVersion: 2 })
    })

    it('hold over versions that changed no setting: a site by hand, a new name, a new description', async () => {
      await use('domain', 'by-hand.example')
      await record()
      await bots.rename(ANN, BOT, 'Daily', later)
      await new PrismaBotsLibraryStore(database).saveProfile(ANN, BOT, { description: 'About' }, later, {
        exists: false,
        published: false,
        review: 'none',
        waiting: null,
        public: null
      })
      const drafts = new PrismaBotDraftRepository(database)

      expect(await bots.settingsUnchangedSince(BOT, 1)).toBe(true)
      expect(await bots.onlyAutomaticSince(BOT, 1)).toBe(false)
      expect(await drafts.create(ANN, BOT, { version: 1, configuration: ownerConfiguration, at: later })).toMatchObject(
        {
          baseVersion: 4
        }
      )
      expect(
        await bots.saveVersion(ANN, BOT, {
          version: 1,
          configuration: { ...ownerConfiguration, itemLimit: 7 },
          at: later
        })
      ).toMatchObject({ version: 5, name: 'Daily' })
    })

    it('are refused for a version that does not exist yet, and for a bot of another user', async () => {
      expect(await bots.onlyAutomaticSince(BOT, 5)).toBe(false)
      expect(await bots.saveVersion(ANN, BOT, { version: 5, configuration: ownerConfiguration, at: later })).toBe(
        'stale-version'
      )
      expect(
        await bots.saveVersion('00000000-0000-4000-8000-00000000000b', BOT, {
          version: 1,
          configuration: ownerConfiguration,
          at: later
        })
      ).toBe('not-found')
    })
  })
})
