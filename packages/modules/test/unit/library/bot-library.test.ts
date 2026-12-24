import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { BotConfiguration, Source } from '@quaerentor/contracts'
import type { User } from '../../../src/accounts/index.js'
import { BotSchedules } from '../../../src/bots/application/bot-schedules.js'
import { BotDrafts, Bots } from '../../../src/bots/index.js'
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
const at = new Date('2026-12-16T10:00:00Z')

/** Drafts that these tests of the live settings never reach. */
const NO_DRAFTS = {
  settingsOfRun: () => Promise.reject(new Error('the live settings take no draft')),
  saveCurrent: () => Promise.reject(new Error('the live settings take no draft'))
}

const base: BotConfiguration = { ...ownerConfiguration, sources: { ...ownerConfiguration.sources, sources: [] } }

describe("the choice of a bot's sources from the library", () => {
  let repository: MemoryLibrary
  let bots: Bots
  let controller: LibraryController
  let library: Library

  beforeEach(() => {
    repository = new MemoryLibrary()
    const queue = new InMemoryJobQueue()
    const store = new MemoryBots()
    bots = new Bots(store, new BotSchedules(queue), { now: () => at }, randomUUID, largeLimits())
    const drafts = new BotDrafts(store, new MemoryBotDrafts(store), bots, { now: () => at })
    library = new Library(repository, queue, { now: () => at }, randomUUID)
    controller = new LibraryController(new BotLibrary(bots, drafts, library, repository, { now: () => at }))
  })

  const botOf = async (user: User, configuration: BotConfiguration = base): Promise<string> => {
    const bot = await bots.create(user, { name: 'News', configuration })
    if (!bot.ok) throw new Error('no bot was made')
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
        maxCandidates: 30,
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

    expect(await sourcesOf(botId)).toEqual([off, expect.objectContaining({ id: 'rss-2', enabled: true })])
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
    expect((await sourcesOf(botId))[0]).toEqual({ ...off, enabled: true })
  })

  it('refuses a second feed of a site from the library too', async () => {
    const botId = await botOf(ANN)
    await controller.add(ANN, botId, feed('https://grid.example/rss'))
    const other = await library.add(BEN.id, feed('https://grid.example/other'))
    if (!other.ok) throw new Error('no entry was made')

    await expect(controller.add(ANN, botId, { sourceId: other.value.id })).rejects.toMatchObject({ status: 422 })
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
      update: () => Promise.resolve({ ok: false, error } as never)
    }
    const refused = new LibraryController(new BotLibrary(failing, NO_DRAFTS, library, repository, { now: () => at }))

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
      update: bots.update.bind(bots)
    }
    const old = new LibraryController(new BotLibrary(stored, NO_DRAFTS, library, repository, { now: () => at }))

    expect((await old.list(ANN, bot.value.id)).sources).toEqual([
      {
        kind: 'feed',
        address: 'http://old.example/rss',
        name: 'old.example',
        dead: false,
        off: false,
        found: false,
        ofRussia: false
      }
    ])
    await old.remove(ANN, bot.value.id, { kind: 'feed', address: 'http://old.example/rss' })
    expect(await sourcesOf(bot.value.id)).toEqual([expect.objectContaining({ feeds: [] })])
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
    expect((await sourcesOf(botId))[0]).toEqual(taken)
  })

  it('refuses a change over a version that was saved meanwhile', async () => {
    const botId = await botOf(ANN)
    const stale = {
      read: bots.read.bind(bots),
      update: () => Promise.resolve({ ok: false, error: 'stale-version' } as const)
    }
    const refused = new LibraryController(new BotLibrary(stale, NO_DRAFTS, library, repository, { now: () => at }))

    await expect(refused.add(ANN, botId, feed('https://grid.example/rss'))).rejects.toMatchObject({ status: 409 })
    expect(repository.uses).toEqual([])
  })
})
