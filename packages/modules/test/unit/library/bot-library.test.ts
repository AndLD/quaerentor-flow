import 'reflect-metadata'
import { jest } from '@jest/globals'
import { randomUUID } from 'node:crypto'
import type { BotConfiguration, Source } from '@quaerentor/contracts'
import type { User } from '../../../src/accounts/index.js'
import { BotSchedules } from '../../../src/bots/application/bot-schedules.js'
import { BotDrafts, Bots, type StoredBot } from '../../../src/bots/index.js'
import { BotLibrary } from '../../../src/library/application/bot-library.js'
import { Library } from '../../../src/library/application/library.js'
import { LibraryController } from '../../../src/library/interfaces/library.controller.js'
import { InMemoryJobQueue } from '../../../src/queue/index.js'
import { MemoryBotDrafts } from '../../support/memory-bot-drafts.js'
import { MemoryBots } from '../../support/memory-bots.js'
import { MemoryLibrary } from '../../support/memory-library.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { largeLimits } from '../../support/plans/no-limits.js'

const userOf = (letter: string): User =>
  ({ id: `00000000-0000-4000-8000-00000000000${letter}`, language: 'en', timeZone: 'UTC' }) as User
const ANN = userOf('a')
const BEN = userOf('b')
const CAL = userOf('c')
const DAN = userOf('d')
const at = new Date('2026-12-16T10:00:00Z')

/** Drafts that these tests of the live settings never reach. */
const NO_DRAFTS = {
  settingsOfRun: () => Promise.reject(new Error('the live settings take no draft')),
  saveCurrent: () => Promise.reject(new Error('the live settings take no draft'))
}

const base: BotConfiguration = { ...ownerConfiguration, sources: { ...ownerConfiguration.sources, sources: [] } }

describe("the choice of a bot's sources from the library", () => {
  let repository: MemoryLibrary
  let store: MemoryBots
  let bots: Bots
  let controller: LibraryController
  let library: Library

  beforeEach(() => {
    repository = new MemoryLibrary()
    const queue = new InMemoryJobQueue()
    store = new MemoryBots()
    store.library = repository
    bots = new Bots(store, new BotSchedules(queue), { now: () => at }, randomUUID, largeLimits())
    const drafts = new BotDrafts(store, new MemoryBotDrafts(store), bots, { now: () => at })
    library = new Library(repository, queue, { now: () => at }, randomUUID)
    controller = new LibraryController(new BotLibrary(bots, drafts, library, repository))
  })

  const botOf = async (user: User, configuration: BotConfiguration = base): Promise<string> => {
    const bot = await bots.create(user, { name: 'News', configuration })
    if (!bot.ok) throw new Error('no bot was made')
    // A new bot that names no source is given the search services (28.7); these tests start from the sources they name, none included
    if (configuration.sources.sources.length === 0) {
      store.bots.set(bot.value.id, {
        ...bot.value,
        configuration: { ...bot.value.configuration, sources: configuration.sources }
      })
    }
    repository.owners.set(bot.value.id, user.id)
    return bot.value.id
  }

  const sourcesOf = async (botId: string): Promise<Source[]> => {
    const bot = await bots.read(ANN, botId)
    if (!bot.ok) throw new Error('no bot was read')
    return bot.value.configuration.sources.sources
  }

  const feed = (address: string, extra = {}): { kind: 'feed'; address: string; name: string; private: boolean } => ({
    kind: 'feed',
    address,
    name: 'Grid',
    private: false,
    ...extra
  })

  it("saves a feed of one's own in a new version of the bot, in a new source of feeds, and removes it again", async () => {
    const botId = await botOf(ANN)
    const { sources } = await controller.add(ANN, botId, feed('https://www.grid.example/rss#top'))

    expect(sources).toEqual([
      expect.objectContaining({ kind: 'feed', address: 'https://grid.example/rss', name: 'Grid', dead: false })
    ])
    expect(sources[0]?.sourceId).toBeDefined()
    expect(await sourcesOf(botId)).toEqual([
      {
        id: 'rss',
        kind: 'rss',
        enabled: true,
        // The save gives the source the share of each query of the bot (I-256)
        maxCandidates: 240,
        feeds: [{ domain: 'grid.example', url: 'https://grid.example/rss' }]
      }
    ])

    const removed = await controller.remove(ANN, botId, { kind: 'feed', address: 'https://grid.example/rss' })
    expect(removed.sources).toEqual([])
    expect(await sourcesOf(botId)).toEqual([expect.objectContaining({ feeds: [] })])
    expect(repository.uses).toEqual([])
    expect(repository.entries.size).toBe(1)
  })

  it('adds beside a switched off source of feeds, keeps one feed a site, and takes the same source again as it is', async () => {
    const off: Source = {
      id: 'rss',
      kind: 'rss',
      enabled: false,
      maxCandidates: 5,
      feeds: [{ domain: 'old.example', url: 'https://old.example/rss' }]
    }
    const botId = await botOf(ANN, { ...base, sources: { ...base.sources, sources: [off] } })
    const added = await controller.add(ANN, botId, feed('https://grid.example/rss'))

    expect(await sourcesOf(botId)).toEqual([
      { ...off, maxCandidates: 240 },
      expect.objectContaining({ id: 'rss-2', enabled: true })
    ])
    expect(added.sources.map((source) => [source.address, source.off])).toEqual([
      ['https://old.example/rss', true],
      ['https://grid.example/rss', false]
    ])
    await controller.add(ANN, botId, feed('https://grid.example/rss'))
    expect(repository.entries.size).toBe(1)
    await expect(controller.add(ANN, botId, feed('https://grid.example/other'))).rejects.toMatchObject({
      status: 422,
      response: { code: 'feed_site_taken' }
    })
    // Nothing of a refused feed joins the library
    expect(repository.entries.size).toBe(1)

    // The feed itself, asked for again, is switched on where it is
    await controller.add(ANN, botId, feed('https://old.example/rss'))
    expect((await sourcesOf(botId))[0]).toEqual({ ...off, maxCandidates: 240, enabled: true })
  })

  it('refuses a second feed of a site from the library too', async () => {
    const botId = await botOf(ANN)
    await controller.add(ANN, botId, feed('https://grid.example/rss'))
    const other = await library.add(BEN.id, feed('https://grid.example/other'))
    if (!other.ok) throw new Error('no entry was made')

    await expect(controller.add(ANN, botId, { sourceId: other.value.id })).rejects.toMatchObject({ status: 422 })
  })

  it('writes a site added or taken away by hand, and the mark "private" set and taken away, each as one change of the user, with its version (I-202, I-207)', async () => {
    const botId = await botOf(ANN)
    const site = { kind: 'outlet', address: 'one.example', name: 'one.example', private: false } as const
    const marked = (value: boolean): { kind: 'outlet'; address: string; private: boolean } => ({
      kind: 'outlet',
      address: 'one.example',
      private: value
    })

    await controller.add(ANN, botId, site)
    await controller.mark(ANN, botId, marked(true))
    await controller.mark(ANN, botId, marked(false))
    await controller.remove(ANN, botId, { kind: 'outlet', address: 'one.example' })

    expect(store.changes.map(({ botId: id, author }) => [id, author])).toEqual(
      Array.from({ length: 4 }, () => [botId, 'user'])
    )
    expect(
      store.changes.map(({ uses }) =>
        (Object.entries(uses) as [string, readonly unknown[]][])
          .filter(([, steps]) => steps.length > 0)
          .map(([step]) => step)
      )
    ).toEqual([['add'], ['setPrivate', 'makePrivate'], ['add', 'setPrivate', 'remove'], ['remove', 'dismiss']])
    // A site that its user took off is kept apart by its domain, so that no run adds it again (28.8); a feed is no site, and takes none
    expect(store.changes.at(-1)?.uses.dismiss).toEqual(['one.example'])
    expect(repository.uses).toEqual([])
  })

  it('keeps no site apart for a feed that is taken away, nor for a site that the bot never had (28.8)', async () => {
    const botId = await botOf(ANN)
    await controller.add(ANN, botId, feed('https://grid.example/rss'))
    await controller.remove(ANN, botId, { kind: 'feed', address: 'https://grid.example/rss' })
    await controller.remove(ANN, botId, { kind: 'outlet', address: 'never.example' })
    expect(store.changes.flatMap(({ uses }) => uses.dismiss ?? [])).toEqual([])
  })

  it('writes the use of a feed with the save of its settings, as one change, and none of its own; a feed that is refused writes nothing', async () => {
    const botId = await botOf(ANN)
    const saved = jest.spyOn(bots, 'update')

    await expect(controller.add(ANN, botId, feed('http://insecure.example/rss'))).rejects.toMatchObject({ status: 422 })
    await controller.add(ANN, botId, feed('https://grid.example/rss'))

    expect(store.changes).toEqual([])
    expect(saved.mock.calls.at(-1)?.[3]?.uses?.add).toHaveLength(1)
    expect(repository.uses).toHaveLength(1)
  })

  it('tells the user of the sites that the service added by itself, and of the sites an erased run took away, newest first, and of no other bot (I-202)', async () => {
    const botId = await botOf(ANN)
    const run = randomUUID()
    store.automaticList.set(botId, [
      {
        version: 3,
        at,
        change: { added: [], removed: [{ kind: 'outlet', address: 'found.example', private: false }] }
      },
      {
        version: 2,
        at,
        change: { added: [{ kind: 'outlet', address: 'found.example', private: false, runId: run }], removed: [] }
      }
    ])

    expect(await controller.automatic(ANN, botId)).toEqual({
      changes: [
        { version: 3, at: at.toISOString(), added: [], removed: [{ kind: 'outlet', address: 'found.example' }] },
        {
          version: 2,
          at: at.toISOString(),
          added: [{ kind: 'outlet', address: 'found.example', runId: run }],
          removed: []
        }
      ]
    })
    await expect(controller.automatic(BEN, botId)).rejects.toMatchObject({ status: 404 })
    await expect(controller.automatic(ANN, 'not-a-uuid')).rejects.toMatchObject({ status: 404 })
  })

  it('keeps both of two sites added at once', async () => {
    const botId = await botOf(ANN)
    const site = (address: string): { kind: 'outlet'; address: string; name: string; private: boolean } => ({
      kind: 'outlet',
      address,
      name: address,
      private: false
    })

    await Promise.all([
      controller.add(ANN, botId, site('one.example')),
      controller.add(ANN, botId, site('two.example'))
    ])

    expect((await controller.list(ANN, botId)).sources.map((source) => source.address)).toEqual([
      'one.example',
      'two.example'
    ])
  })

  it('tells a site and a feed that belong to Russia, by their ending and by the list (I-94)', async () => {
    const botId = await botOf(ANN)
    await controller.add(ANN, botId, { kind: 'outlet', address: 'https://www.tass.com/', name: 'TASS', private: true })
    await controller.add(ANN, botId, { kind: 'feed', address: 'https://lenta.ru/rss/', name: 'Lenta', private: true })
    await controller.add(ANN, botId, { kind: 'feed', address: 'https://grid.example/rss', name: 'Grid', private: true })

    const told = Object.fromEntries((await controller.list(ANN, botId)).sources.map((s) => [s.address, s.ofRussia]))

    expect(told).toEqual({ 'tass.com': true, 'https://lenta.ru/rss/': true, 'https://grid.example/rss': false })
  })

  it('keeps a site in the set of the bot by its registrable domain, those the runs found marked, and takes it off', async () => {
    const botId = await botOf(ANN)
    const added = await controller.add(ANN, botId, {
      kind: 'outlet',
      address: 'https://news.grid.example/about',
      name: 'Grid site',
      private: true
    })
    expect(added.sources).toEqual([
      expect.objectContaining({ kind: 'outlet', address: 'grid.example', found: false, dead: false })
    ])
    expect(await sourcesOf(botId)).toEqual([])
    repository.uses.forEach((use) => (use.found = true))

    expect((await controller.list(ANN, botId)).sources[0]?.found).toBe(true)
    expect((await controller.list(ANN, botId)).sources[0]?.ofRussia).toBe(false)
    expect((await controller.remove(ANN, botId, { kind: 'outlet', address: 'grid.example' })).sources).toEqual([])
  })

  it("never shows, adds or lets change another user's private source or bot", async () => {
    const botId = await botOf(ANN)
    await controller.add(ANN, botId, feed('https://secret.example/rss', { private: true }))
    const [secret] = (await controller.catalog(ANN)).sources
    expect(secret).toMatchObject({ own: 'private' })
    const theirs = await botOf(BEN)

    expect(await controller.catalog(BEN)).toEqual({ sources: [] })
    await expect(controller.add(BEN, theirs, { sourceId: secret?.id ?? '' })).rejects.toMatchObject({ status: 404 })
    await expect(controller.list(BEN, botId)).rejects.toMatchObject({ status: 404 })
    await expect(controller.add(BEN, botId, { sourceId: secret?.id ?? '' })).rejects.toMatchObject({ status: 404 })
    await expect(
      controller.remove(BEN, botId, { kind: 'feed', address: 'https://secret.example/rss' })
    ).rejects.toMatchObject({ status: 404 })
    expect((await controller.list(ANN, botId)).sources).toHaveLength(1)
  })

  it('shows another user the address of a source that three users chose and no admin approved, and its typed name once approved (I-206)', async () => {
    // One user with three bots is one choice
    for (let n = 0; n < 3; n++) {
      await controller.add(ANN, await botOf(ANN), feed('https://www.grid.example/rss', { name: 'My private note' }))
    }
    const [entry] = (await controller.catalog(ANN)).sources
    expect(entry).toMatchObject({ name: 'My private note', own: 'pending' })
    expect((await controller.catalog(DAN)).sources).toEqual([])

    await controller.add(BEN, await botOf(BEN), feed('https://www.grid.example/rss', { name: 'Another note' }))
    expect((await controller.catalog(DAN)).sources).toEqual([])
    await controller.add(CAL, await botOf(CAL), feed('https://www.grid.example/rss', { name: 'A third note' }))

    const [offered] = (await controller.catalog(DAN)).sources
    expect(offered).toMatchObject({ id: entry?.id, name: 'grid.example' })
    expect(offered).not.toHaveProperty('own')
    expect((await controller.catalog(ANN)).sources[0]?.name).toBe('My private note')

    await library.review(entry?.id ?? '', true)
    expect((await controller.catalog(DAN)).sources[0]?.name).toBe('My private note')
  })

  it('gives a shared source to another user without its author, with its tags and its dead mark', async () => {
    const botId = await botOf(ANN)
    await controller.add(ANN, botId, feed('https://grid.example/rss'))
    const [entry] = (await controller.catalog(ANN)).sources
    await library.review(entry?.id ?? '', true)
    await repository.setTags(entry?.id ?? '', { topics: ['energy'], country: null, language: null, content: null })
    await repository.saveCheck(entry?.id ?? '', { feedState: 'answering', failedChecks: 0 })

    const [shared] = (await controller.catalog(BEN)).sources
    expect(shared).toEqual({
      id: entry?.id,
      kind: 'feed',
      address: 'https://grid.example/rss',
      name: 'Grid',
      tags: { topics: ['energy'], country: null, language: null, content: null },
      dead: false
    })
    const theirs = await botOf(BEN)
    expect((await controller.add(BEN, theirs, { sourceId: shared?.id ?? '' })).sources).toHaveLength(1)
  })

  it.each([
    ['a feed over HTTP', feed('http://grid.example/rss')],
    ['a feed of an address in numbers', feed('https://10.0.0.1/rss')],
    ['a site in numbers', { kind: 'outlet', address: '192.168.0.1', name: 'Box', private: true } as const],
    ['what is no address', feed('nonsense')]
  ])('refuses %s, and keeps nothing of it', async (_what, added) => {
    const botId = await botOf(ANN)

    await expect(controller.add(ANN, botId, added)).rejects.toMatchObject({
      status: 422,
      response: { code: 'source_address' }
    })
    expect(repository.entries.size).toBe(0)
    expect(await sourcesOf(botId)).toEqual([])
  })

  it.each([
    [{ limit: 'topicsPerBot' }, 403],
    ['insecure-feed', 400],
    ['not-found', 404]
  ])('tells the refusal of %o of the save by its status', async (error, status) => {
    const botId = await botOf(ANN)
    const failing = {
      read: bots.read.bind(bots),
      update: () => Promise.resolve({ ok: false, error } as never),
      changeSources: () => Promise.resolve(false),
      automaticSources: () => Promise.resolve(null)
    }
    const refused = new LibraryController(new BotLibrary(failing, NO_DRAFTS, library, repository))

    await expect(refused.add(ANN, botId, feed('https://grid.example/rss'))).rejects.toMatchObject({ status })
  })

  it('lists a feed that the configuration has with no entry of the library by its site, and removes it', async () => {
    const rss: Source = {
      id: 'rss',
      kind: 'rss',
      enabled: true,
      maxCandidates: 5,
      feeds: [{ domain: 'old.example', url: 'http://old.example/rss' }]
    }
    const bot = await bots.create(ANN, { name: 'News', configuration: base })
    if (!bot.ok) throw new Error('no bot was made')
    const read = bots.read.bind(bots)
    const stored = {
      read: async (user: User, id: string) => {
        const result = await read(user, id)
        if (!result.ok) return result
        const sources = { ...result.value.configuration.sources, sources: [rss] }
        return {
          ok: true as const,
          value: { ...result.value, configuration: { ...result.value.configuration, sources } }
        }
      },
      update: bots.update.bind(bots),
      changeSources: bots.changeSources.bind(bots),
      automaticSources: () => Promise.resolve(null)
    }
    const old = new LibraryController(new BotLibrary(stored, NO_DRAFTS, library, repository))

    expect((await old.list(ANN, bot.value.id)).sources).toEqual([
      {
        kind: 'feed',
        address: 'http://old.example/rss',
        name: 'old.example',
        dead: false,
        off: false,
        found: false,
        ofRussia: false,
        private: false,
        shared: false
      }
    ])
    await old.remove(ANN, bot.value.id, { kind: 'feed', address: 'http://old.example/rss' })
    expect(await sourcesOf(bot.value.id)).toEqual([expect.objectContaining({ feeds: [] })])
  })

  describe('the mark "Private" of a source (I-197)', () => {
    const own = (address: string): ReturnType<typeof feed> => feed(address)
    const marked = (value: boolean, address = 'https://grid.example/rss'): Parameters<typeof controller.mark>[2] => ({
      kind: 'feed',
      address,
      private: value
    })
    const onlyFeed = async (botId: string, user: User = ANN): Promise<{ private: boolean; shared: boolean }> => {
      const [source] = (await controller.list(user, botId)).sources
      return { private: source?.private ?? false, shared: source?.shared ?? false }
    }

    it('is off for a new source, and a source that its user added private is marked from the start', async () => {
      const botId = await botOf(ANN)
      await controller.add(ANN, botId, own('https://grid.example/rss'))
      expect(await onlyFeed(botId)).toEqual({ private: false, shared: true })

      const second = await botOf(ANN)
      await controller.add(ANN, second, feed('https://mine.example/rss', { private: true }))
      expect(await onlyFeed(second)).toEqual({ private: true, shared: false })
    })

    it('makes the entry that the user added and nobody else uses private too, and joins the library again as a new one when it is switched off', async () => {
      const botId = await botOf(ANN)
      await controller.add(ANN, botId, own('https://grid.example/rss'))
      const [entry] = (await controller.catalog(ANN)).sources

      await controller.mark(ANN, botId, marked(true))
      expect(await onlyFeed(botId)).toEqual({ private: true, shared: false })
      expect((await controller.catalog(ANN)).sources).toEqual([
        expect.objectContaining({ id: entry?.id, own: 'private' })
      ])
      expect((await controller.catalog(BEN)).sources).toEqual([])

      const back = await controller.mark(ANN, botId, marked(false))
      expect(back.sources).toEqual([expect.objectContaining({ private: false, shared: true })])
      const entries = [...repository.entries.values()]
      const joined = entries.find((each) => each.visibility === 'pending')
      expect(joined).toMatchObject({ address: 'https://grid.example/rss', addedBy: ANN.id })
      expect(joined?.id).not.toBe(entry?.id)
      expect(repository.uses.map((use) => use.entryId)).toEqual([joined?.id])
      expect(back.sources[0]?.sourceId).toBe(joined?.id)
    })

    it('hides only that the bot uses a source that the library holds for others, and says that it stays', async () => {
      const botId = await botOf(ANN)
      const theirs = await library.add(BEN.id, feed('https://grid.example/rss'))
      if (!theirs.ok) throw new Error('no entry was made')
      await library.review(theirs.value.id, true)
      await controller.add(ANN, botId, { sourceId: theirs.value.id })
      const version = (await bots.read(ANN, botId)).ok

      await controller.mark(ANN, botId, marked(true))
      expect(await onlyFeed(botId)).toEqual({ private: true, shared: true })
      expect((await library.visibleTo(BEN.id)).map(({ id }) => id)).toEqual([theirs.value.id])
      expect(repository.entries.get(theirs.value.id)?.visibility).toBe('approved')
      expect(version).toBe(true)

      await controller.mark(ANN, botId, marked(false))
      expect(await onlyFeed(botId)).toEqual({ private: false, shared: true })
      expect(repository.entries.size).toBe(1)
    })

    it('keeps the entry of the user in the library while a copy of a public bot uses it, though the copy is no choice of its own (I-206)', async () => {
      const botId = await botOf(ANN)
      const copy = await botOf(BEN)
      await controller.add(ANN, botId, own('https://grid.example/rss'))
      const [entry] = [...repository.entries.values()]
      repository.copies.add(copy)
      await repository.addUse(copy, entry?.id ?? '', at)

      await controller.mark(ANN, botId, marked(true))

      expect(await onlyFeed(botId)).toEqual({ private: true, shared: true })
      expect(repository.entries.get(entry?.id ?? '')?.visibility).toBe('pending')
    })

    it('keeps the entry of the user in the library when another bot uses it, and hides the bot alone', async () => {
      const botId = await botOf(ANN)
      const other = await botOf(ANN)
      await controller.add(ANN, botId, own('https://grid.example/rss'))
      await controller.add(ANN, other, own('https://grid.example/rss'))

      await controller.mark(ANN, botId, marked(true))

      expect(await onlyFeed(botId)).toEqual({ private: true, shared: true })
      expect(await onlyFeed(other)).toEqual({ private: false, shared: true })
      expect([...repository.entries.values()].map(({ visibility }) => visibility)).toEqual(['pending'])
    })

    it('marks a site of the set, and takes the mark off again', async () => {
      const botId = await botOf(ANN)
      await controller.add(ANN, botId, { kind: 'outlet', address: 'grid.example', name: 'Grid', private: false })
      const site = { kind: 'outlet', address: 'grid.example' } as const

      expect((await controller.mark(ANN, botId, { ...site, private: true })).sources[0]).toMatchObject({
        private: true,
        shared: false
      })
      expect((await controller.mark(ANN, botId, { ...site, private: false })).sources[0]).toMatchObject({
        private: false,
        shared: true
      })
    })

    it('leaves what the bot reads as it was: the version of the bot and its feeds do not change', async () => {
      const botId = await botOf(ANN)
      await controller.add(ANN, botId, own('https://grid.example/rss'))
      const before = await bots.read(ANN, botId)

      await controller.mark(ANN, botId, marked(true))

      expect(await bots.read(ANN, botId)).toEqual(before)
    })

    it('makes a feed private that the configuration has with no entry, and takes nothing off one that is not', async () => {
      const bot = await bots.create(ANN, { name: 'News', configuration: base })
      if (!bot.ok) throw new Error('no bot was made')
      const rss: Source = {
        id: 'rss',
        kind: 'rss',
        enabled: true,
        maxCandidates: 5,
        feeds: [{ domain: 'old.example', url: 'https://old.example/rss' }]
      }
      const read = bots.read.bind(bots)
      const stored = {
        read: async (user: User, id: string) => {
          const result = await read(user, id)
          if (!result.ok) return result
          const sources = { ...result.value.configuration.sources, sources: [rss] }
          return {
            ok: true as const,
            value: { ...result.value, configuration: { ...result.value.configuration, sources } }
          }
        },
        update: bots.update.bind(bots),
        changeSources: bots.changeSources.bind(bots),
        automaticSources: () => Promise.resolve(null)
      }
      const old = new LibraryController(new BotLibrary(stored, NO_DRAFTS, library, repository))
      const address = 'https://old.example/rss'

      expect((await old.mark(ANN, bot.value.id, marked(false, address))).sources).toEqual([
        expect.objectContaining({ address, private: false, shared: false })
      ])
      expect(repository.entries.size).toBe(0)
      const made = await old.mark(ANN, bot.value.id, marked(true, address))
      expect(made.sources).toEqual([expect.objectContaining({ address, private: true, shared: false })])
      expect((await old.catalog(BEN)).sources).toEqual([])
    })

    it('keeps the use of a feed, with its mark, when the draft takes the feed out and the saved settings hold it still (I-193)', async () => {
      const botId = await botOf(ANN)
      await controller.add(ANN, botId, own('https://grid.example/rss'))
      await controller.mark(ANN, botId, marked(true))
      const withoutFeed = (live: StoredBot): StoredBot => ({
        ...live,
        configuration: {
          ...live.configuration,
          sources: {
            ...live.configuration.sources,
            sources: live.configuration.sources.sources.map((source) =>
              source.kind === 'rss' ? { ...source, feeds: [] } : source
            )
          }
        }
      })
      const drafted = new LibraryController(
        new BotLibrary(
          bots,
          {
            settingsOfRun: (user: User, id: string) =>
              bots
                .read(user, id)
                .then((read) =>
                  read.ok ? { ok: true as const, value: { bot: withoutFeed(read.value), draft: true } } : read
                ),
            saveCurrent: () => Promise.resolve({ ok: true as const, value: {} as never })
          },
          library,
          repository
        )
      )

      await drafted.removeFromDraft(ANN, botId, { kind: 'feed', address: 'https://grid.example/rss' })

      // The saved settings still read the feed, so the mark that keeps it from the public stays
      expect(await onlyFeed(botId)).toEqual({ private: true, shared: false })
    })

    it('never makes the entry of another bot private, when the feed is marked on a bot that has no use of it yet (I-207)', async () => {
      const first = await botOf(ANN)
      await controller.add(ANN, first, own('https://grid.example/rss'))
      const holding: Source = {
        id: 'rss',
        kind: 'rss',
        enabled: true,
        maxCandidates: 5,
        feeds: [{ domain: 'grid.example', url: 'https://grid.example/rss' }]
      }
      const second = await botOf(ANN, { ...base, sources: { ...base.sources, sources: [holding] } })

      await controller.mark(ANN, second, marked(true))

      // The first bot still reads the feed as a shared one, and the entry that it uses is not private
      expect(await onlyFeed(first)).toEqual({ private: false, shared: true })
      expect([...repository.entries.values()].map(({ visibility }) => visibility)).toEqual(['pending'])
    })

    it('refuses a source that the bot does not take, and the bot of another user', async () => {
      const botId = await botOf(ANN)

      await expect(controller.mark(ANN, botId, marked(true))).rejects.toMatchObject({ status: 404 })
      await controller.add(ANN, botId, own('https://grid.example/rss'))
      await expect(controller.mark(BEN, botId, marked(true))).rejects.toMatchObject({ status: 404 })
      await expect(controller.mark(ANN, botId, marked(true, 'nonsense'))).rejects.toMatchObject({ status: 404 })
      expect(await onlyFeed(botId)).toEqual({ private: false, shared: true })
    })

    it('is made on the draft of the bot as well, over the same use', async () => {
      const botId = await botOf(ANN)
      await controller.add(ANN, botId, own('https://grid.example/rss'))
      const drafted = new LibraryController(
        new BotLibrary(
          bots,
          {
            settingsOfRun: (user: User, id: string) =>
              bots
                .read(user, id)
                .then((read) => (read.ok ? { ok: true as const, value: { bot: read.value, draft: false } } : read)),
            saveCurrent: NO_DRAFTS.saveCurrent
          },
          library,
          repository
        )
      )

      await drafted.markInDraft(ANN, botId, marked(true))

      expect(await onlyFeed(botId)).toEqual({ private: true, shared: false })
    })

    describe('says "Private" by the mark of this bot alone, and looks through no other source of the user (I-201)', () => {
      const ADDRESS = 'https://grid.example/rss'
      const holding = (): BotConfiguration => ({
        ...base,
        sources: {
          ...base.sources,
          sources: [
            {
              id: 'rss',
              kind: 'rss',
              enabled: true,
              maxCandidates: 5,
              feeds: [{ domain: 'grid.example', url: ADDRESS }]
            }
          ]
        }
      })

      /** The user keeps the feed private on a bot of theirs, and another user's bot has it as a source that waits for the review. */
      const keptElsewhere = async (): Promise<string> => {
        const mine = await botOf(BEN)
        await controller.add(BEN, mine, feed(ADDRESS, { private: true }))
        await controller.add(ANN, await botOf(ANN), feed(ADDRESS))
        return mine
      }

      it('calls a feed of the configuration that the bot has no use of public, though the user keeps the same one private on another bot', async () => {
        await keptElsewhere()
        const copy = await botOf(BEN, holding())

        expect((await onlyFeed(copy, BEN)).private).toBe(false)
      })

      it('names a source that no admin approved and that another user typed by its address, and one the user typed by their own name', async () => {
        await controller.add(ANN, await botOf(ANN), feed(ADDRESS, { name: 'Ann’s secret desk' }))
        const copy = await botOf(BEN, holding())
        const shared = [...repository.entries.values()].find(({ visibility }) => visibility !== 'private')
        if (shared === undefined) throw new Error('the shared entry is there')
        await repository.addUse(copy, shared.id, at)

        expect((await controller.list(BEN, copy)).sources.map(({ name }) => name)).toEqual(['grid.example'])
        expect((await controller.list(ANN, await botOf(ANN, holding()))).sources.map(({ name }) => name)).toEqual([
          'Ann’s secret desk'
        ])
      })

      it('calls a feed public that the bot uses as the shared entry, and private once its use is marked, while the other bot stays private', async () => {
        const mine = await keptElsewhere()
        const copy = await botOf(BEN, holding())
        const shared = [...repository.entries.values()].find(({ visibility }) => visibility !== 'private')
        if (shared === undefined) throw new Error('the shared entry is there')
        await repository.addUse(copy, shared.id, at)

        expect(await onlyFeed(copy, BEN)).toEqual({ private: false, shared: true })
        expect(await onlyFeed(mine, BEN)).toEqual({ private: true, shared: false })

        await controller.mark(BEN, copy, marked(true, ADDRESS))

        expect(await onlyFeed(copy, BEN)).toEqual({ private: true, shared: true })
        expect(await onlyFeed(mine, BEN)).toEqual({ private: true, shared: false })
      })
    })
  })

  it('names a new source of feeds apart from a source of that name, and leaves other sources as they are', async () => {
    const taken: Source = {
      id: 'rss',
      kind: 'google-news-rss',
      enabled: true,
      maxCandidates: 5,
      searchesPerRun: 1,
      edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
      url: 'https://news.google.com/rss/search',
      requestSpacingMs: 0
    }
    const botId = await botOf(ANN, { ...base, sources: { ...base.sources, sources: [taken] } })
    await controller.add(ANN, botId, feed('https://grid.example/rss'))

    expect((await sourcesOf(botId)).map((source) => source.id)).toEqual(['rss', 'rss-2'])
    await controller.remove(ANN, botId, { kind: 'feed', address: 'https://grid.example/rss' })
    await controller.remove(ANN, botId, { kind: 'feed', address: 'https://grid.example/rss' })
    // The bot's queries give a source the room for each of them (I-256)
    expect((await sourcesOf(botId))[0]).toEqual({ ...taken, maxCandidates: 240, searchesPerRun: 12 })
  })

  it('refuses a change over a version that was saved meanwhile', async () => {
    const botId = await botOf(ANN)
    const stale = {
      read: bots.read.bind(bots),
      update: () => Promise.resolve({ ok: false, error: 'stale-version' } as const),
      changeSources: () => Promise.resolve(false),
      automaticSources: () => Promise.resolve(null)
    }
    const refused = new LibraryController(new BotLibrary(stale, NO_DRAFTS, library, repository))

    await expect(refused.add(ANN, botId, feed('https://grid.example/rss'))).rejects.toMatchObject({ status: 409 })
    expect(repository.uses).toEqual([])
  })
})
