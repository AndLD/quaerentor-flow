import { MemoryBotKeys } from '../../../support/memory-bot-keys.js'
import { RunKeys, SERVICE_KEY_HELD } from '../../../../src/service-keys/index.js'
import { keysAre } from '../../../support/key-check.js'
import { type BotConfiguration, bingNewsSourceOf, googleNewsSourceOf, type Source } from '@quaerentor/contracts'
import { type FoundItems, type Logger, RUN_TRIGGER } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../../../src/accounts/index.js'
import { BotSources } from '../../../../src/search/application/bot-sources.js'
import type { ItemSearcher } from '../../../../src/search/application/item-searcher.js'
import { searchBudgetOf, type SourceSettings } from '../../../../src/search/domain/source-settings.js'
import { type OutletsOfBots, SearchFailed } from '../../../../src/search/index.js'
import { FakeCipher } from '../../../support/fake-cipher.js'
import { MemoryKeys } from '../../../support/memory-keys.js'
import { NO_OUTLETS } from '../../../support/search/no-outlets.js'
import { ownerConfiguration } from '../../../support/owner-configuration.js'
import { RecordingNotifier } from '../../../support/notifications/memory-notifications.js'
import { runKeysOf } from '../../../support/run-keys.js'

const USER = '00000000-0000-4000-8000-00000000000a'
const BOT = { userId: USER, botId: '00000000-0000-4000-8000-0000000000b1', trigger: RUN_TRIGGER.Manual }
const log: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const keysOf: string[] = []
const searchers = {
  searcherOf: (_settings: unknown, key: string | null): ItemSearcher => {
    keysOf.push(String(key))
    return { search: () => Promise.resolve([]) }
  }
}
const withoutTavily: BotConfiguration['sources'] = {
  ...ownerConfiguration.sources,
  sources: ownerConfiguration.sources.sources.filter((source) => source.kind !== 'tavily')
}

describe("a bot's sources for a run", () => {
  beforeEach(() => {
    keysOf.length = 0
  })

  it("takes the user's key of Tavily only when an enabled source needs it, and refuses a run without it", async () => {
    const store = new MemoryKeys()
    const sources = new BotSources(
      runKeysOf(new UserKeys(store, new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())),
      searchers,
      NO_OUTLETS,
      log
    )
    await expect(sources.forRun(BOT, ownerConfiguration.sources, 1)).rejects.toThrow(
      new SearchFailed("the bot's user has no key of Tavily")
    )
    expect((await sources.forRun(BOT, withoutTavily, 1)).key).toBeNull()
    await new ApiKeys(store, new FakeCipher(), keysAre(), { now: () => new Date(0) }, new RecordingNotifier()).save(
      USER,
      'tavily',
      'tvly-key'
    )
    expect((await sources.forRun(BOT, ownerConfiguration.sources, 1)).key).toBe('tvly-key')
    expect(
      await (
        await sources.searchOf(BOT, ownerConfiguration.sources, 1)
      ).search('q', { from: new Date(0), to: new Date(1) })
    ).toEqual([])
  })

  it("takes the service's key for a test run, and goes without Tavily when the service has none with room", async () => {
    let room = true
    const sources = new BotSources(
      new RunKeys(
        { open: () => Promise.reject(new Error("a test run never opens a user's key")) },
        { hasRoom: () => Promise.resolve(room) },
        () => () => Promise.resolve(new Response('{}'))
      ),
      searchers,
      NO_OUTLETS,
      log
    )
    const test = { ...BOT, trigger: RUN_TRIGGER.Test, web: true }

    // A run that was not counted as a wider one asks Tavily nothing, a source of the bot's own included (I-141)
    expect((await sources.forRun({ ...test, web: false }, ownerConfiguration.sources, 1)).key).toBeNull()
    expect((await sources.forRun(test, ownerConfiguration.sources, 1)).key).toBe(SERVICE_KEY_HELD)
    room = false
    const without = await sources.forRun(test, ownerConfiguration.sources, 1)

    expect(without.key).toBeNull()
    await expect(without.sources.search('q', { from: new Date(0), to: new Date(1) })).rejects.toThrow(
      'no source of the search is enabled'
    )
  })

  it("searches the web too in a wider test run, on the service's key, and in no run of another kind", async () => {
    const sources = new BotSources(
      new RunKeys(
        { open: () => Promise.resolve(null) },
        { hasRoom: () => Promise.resolve(true) },
        () => () => Promise.resolve(new Response('{}'))
      ),
      searchers,
      NO_OUTLETS,
      log
    )
    const test = { ...BOT, trigger: RUN_TRIGGER.Test, web: true, wider: 'uk' as const }

    // The bot has no source of Tavily: the run adds one, with the service's key
    expect((await sources.forRun(test, withoutTavily, 1)).key).toBe(SERVICE_KEY_HELD)
    expect(keysOf).toHaveLength(withoutTavily.sources.filter((source) => source.enabled).length + 1)
    // A bot that searches Tavily itself gets no second one
    keysOf.length = 0
    await sources.forRun(test, ownerConfiguration.sources, 1)
    expect(keysOf).toHaveLength(ownerConfiguration.sources.sources.filter((source) => source.enabled).length)
    // A scheduled run never takes the service's key, whatever it is told
    expect((await sources.forRun({ ...BOT, wider: 'uk' }, withoutTavily, 1)).key).toBeNull()
  })

  describe('a bot stored with the budget of a new one (I-256)', () => {
    const stored: BotConfiguration['sources'] = {
      ...withoutTavily,
      sources: [
        { ...googleNewsSourceOf('uk'), searchesPerRun: 1, maxCandidates: 30 } as Source,
        { ...bingNewsSourceOf('uk'), enabled: false },
        { ...googleNewsSourceOf('uk'), id: 'google-roomy', searchesPerRun: 40, maxCandidates: 240 } as Source
      ]
    }
    const WINDOW = { from: new Date('2026-12-01T05:00:00Z'), to: new Date('2026-12-02T05:00:00Z') }
    const asked: SourceSettings[] = []
    const reading = {
      searcherOf: (settings: SourceSettings): ItemSearcher => {
        asked.push(settings)
        return { search: () => Promise.resolve([]) }
      }
    }
    const sourcesOf = (): BotSources =>
      new BotSources(
        runKeysOf(new UserKeys(new MemoryKeys(), new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())),
        reading,
        NO_OUTLETS,
        log
      )

    beforeEach(() => {
      asked.length = 0
    })

    it('asks its source for every query of the run, as a bot saved now would, and lowers no budget that a user set', async () => {
      const run = await sourcesOf().forRun(BOT, stored, 11)

      expect(asked.map((settings) => searchBudgetOf(settings))).toEqual([11, 40])
      expect(asked.map(({ maxCandidates }) => maxCandidates)).toEqual([220, 240])
      await expect(run.sources.search('q', WINDOW)).resolves.toEqual([])
      expect(run.sources.failures()).toEqual([])
    })

    it('leaves the stored settings as they are, so that the page still shows what the user saved', async () => {
      await sourcesOf().forRun(BOT, stored, 11)

      expect(stored.sources[0]).toMatchObject({ searchesPerRun: 1, maxCandidates: 30 })
    })

    it('gives the search of a wider test run no more than the one search it has, whatever the queries', async () => {
      const sources = new BotSources(
        new RunKeys(
          { open: () => Promise.resolve(null) },
          { hasRoom: () => Promise.resolve(true) },
          () => () => Promise.resolve(new Response('{}'))
        ),
        reading,
        NO_OUTLETS,
        log
      )

      await sources.forRun({ ...BOT, trigger: RUN_TRIGGER.Test, web: true, wider: 'uk' }, stored, 11)

      expect(asked.find(({ kind }) => kind === 'tavily')).toMatchObject({ searchesPerRun: 1, maxCandidates: 30 })
    })
  })

  describe('with the option to leave out media from Russia (I-94)', () => {
    const WINDOW = { from: new Date('2026-12-01T05:00:00Z'), to: new Date('2026-12-02T05:00:00Z') }
    const item = (link: string): FoundItems => ({
      title: link,
      link,
      source: new URL(link).hostname,
      summary: link,
      publishedAt: new Date('2026-12-01T09:00:00Z')
    })
    const news = [
      item('https://ukrinform.ua/1'),
      item('https://lenta.ru/2'),
      item('https://eadaily.com/3'),
      item('https://own.example/4')
    ]
    const answering = { searcherOf: (): ItemSearcher => ({ search: () => Promise.resolve(news) }) }
    const sourcesOf = (outlets: OutletsOfBots = NO_OUTLETS): BotSources =>
      new BotSources(
        runKeysOf(new UserKeys(new MemoryKeys(), new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())),
        answering,
        outlets,
        log
      )
    const google: BotConfiguration['sources']['sources'] = [
      {
        id: 'google',
        kind: 'google-news-rss',
        enabled: true,
        maxCandidates: 40,
        searchesPerRun: 4,
        edition: { hl: 'ru', gl: 'UA', ceid: 'UA:ru' },
        url: 'https://news.google.com/rss/search',
        requestSpacingMs: 0
      }
    ]
    const configured = (changes: Partial<BotConfiguration['sources']>): BotConfiguration['sources'] => ({
      ...withoutTavily,
      sources: google,
      ...changes
    })
    const linksOf = async (sources: BotConfiguration['sources'], outlets?: OutletsOfBots): Promise<string[]> => {
      const run = await sourcesOf(outlets).forRun(BOT, sources, 1)
      const found = await run.sources.search('q', WINDOW)
      return found.map(({ link }) => link)
    }

    it('keeps every item while it is off, as a bot stored before it does', async () => {
      expect(await linksOf(configured({ leaveOutRussia: false }))).toHaveLength(4)
    })

    it('leaves out the media of Russia in every item of a source, and counts them for the page of the run', async () => {
      const run = await sourcesOf().forRun(BOT, configured({ leaveOutRussia: true }), 1)

      expect((await run.sources.search('q', WINDOW)).map(({ link }) => link)).toEqual([
        'https://ukrinform.ua/1',
        'https://own.example/4'
      ])
      expect(run.sources.leftOutOfRussia()).toBe(2)
    })

    it('reads what the user added by hand: a site chosen in the library, and a feed of the configuration', async () => {
      const feeds = {
        id: 'feeds',
        kind: 'rss' as const,
        enabled: false,
        maxCandidates: 10,
        feeds: [{ domain: 'lenta.ru', url: 'https://lenta.ru/rss' }]
      }
      const chosen: OutletsOfBots = {
        activeOf: () => Promise.resolve([{ domain: 'eadaily.com', byHand: true }])
      }

      expect(await linksOf(configured({ leaveOutRussia: true, sources: [...google, feeds] }), chosen)).toEqual([
        'https://ukrinform.ua/1',
        'https://lenta.ru/2',
        'https://eadaily.com/3',
        'https://own.example/4'
      ])
    })

    it("puts the user's own block first, a whole ending included, for a bot in any language and with the option off", async () => {
      expect(await linksOf(configured({ blocked: ['.ru', 'own.example'] }))).toEqual([
        'https://ukrinform.ua/1',
        'https://eadaily.com/3'
      ])
    })
  })

  describe('with the feeds of the sites its runs found (I-239)', () => {
    const WINDOW = { from: new Date('2026-12-01T05:00:00Z'), to: new Date('2026-12-02T05:00:00Z') }
    const found: OutletsOfBots = {
      activeOf: () =>
        Promise.resolve([
          { domain: 'news.example', feedUrl: 'https://news.example/rss' },
          { domain: 'city.example', feedUrl: 'https://city.example/rss' },
          { domain: 'nofeed.example' }
        ])
    }
    const google: BotConfiguration['sources']['sources'][number] = {
      id: 'google',
      kind: 'google-news-rss',
      enabled: true,
      maxCandidates: 40,
      searchesPerRun: 4,
      edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
      url: 'https://news.google.com/rss/search',
      requestSpacingMs: 0
    }
    const feeds = (enabled: boolean): BotConfiguration['sources']['sources'][number] => ({
      id: 'rss',
      kind: 'rss',
      enabled,
      maxCandidates: 12,
      feeds: [{ domain: 'own.example', url: 'https://own.example/rss' }]
    })
    const made: { id: string; maxCandidates: number }[] = []
    /** Google News refuses, a source of feeds answers with an item of each feed that it is to read. */
    const factory = {
      searcherOf: (
        settings: { id: string; kind: string; maxCandidates: number; feeds?: { domain: string; url: string }[] },
        _key: string | null,
        outlets: { feeds(own: readonly { domain: string; url: string }[]): Promise<{ domain: string; url: string }[]> }
      ): ItemSearcher => {
        made.push({ id: settings.id, maxCandidates: settings.maxCandidates })
        if (settings.kind !== 'rss') return { search: () => Promise.reject(new SearchFailed('Google News refused')) }
        return {
          search: async () =>
            (await outlets.feeds(settings.feeds ?? [])).map(({ domain }) => ({
              title: domain,
              link: `https://${domain}/1`,
              source: domain,
              summary: domain,
              publishedAt: new Date('2026-12-01T09:00:00Z')
            }))
        }
      }
    }
    const configured = (...settings: BotConfiguration['sources']['sources']): BotConfiguration['sources'] => ({
      ...withoutTavily,
      sources: settings
    })
    const sourcesOf = (outlets: OutletsOfBots): BotSources =>
      new BotSources(
        runKeysOf(new UserKeys(new MemoryKeys(), new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())),
        factory as never,
        outlets,
        log
      )
    const linksOf = async (sources: BotConfiguration['sources'], outlets: OutletsOfBots): Promise<string[]> => {
      const run = await sourcesOf(outlets).forRun(BOT, sources, 1)
      return (await run.sources.search('q', WINDOW)).map(({ link }) => link)
    }

    beforeEach(() => {
      made.length = 0
    })

    it('reads them with a source of feeds that the run makes, by the numbers of a new one, and goes on when the other sources failed', async () => {
      expect(await linksOf(configured(google), found)).toEqual(['https://news.example/1', 'https://city.example/1'])
      expect(made).toEqual([
        { id: 'google', maxCandidates: 40 },
        { id: 'rss', maxCandidates: 30 }
      ])
    })

    it('names the source that it makes with an id that the bot has not, and writes nothing into its settings', async () => {
      const sources = configured({ ...google, id: 'rss' })
      const before = JSON.stringify(sources)

      await linksOf(sources, found)

      expect(made.map(({ id }) => id)).toEqual(['rss', 'rss-2'])
      expect(JSON.stringify(sources)).toBe(before)
    })

    it('reads nothing of them while the source of feeds is switched off, as the user left it, and reads as before when it is on', async () => {
      expect(await linksOf(configured(google, feeds(false)), found)).toEqual([])
      expect(made.map(({ id }) => id)).toEqual(['google'])

      expect(await linksOf(configured(google, feeds(true)), found)).toEqual([
        'https://own.example/1',
        'https://news.example/1',
        'https://city.example/1'
      ])
      expect(made.at(-1)).toEqual({ id: 'rss', maxCandidates: 12 })
    })

    it('makes no source when no site has a feed, as before', async () => {
      const none: OutletsOfBots = { activeOf: () => Promise.resolve([{ domain: 'nofeed.example' }]) }

      expect(await linksOf(configured(google), none)).toEqual([])
      expect(await linksOf(configured(google), NO_OUTLETS)).toEqual([])
      expect(made.map(({ id }) => id)).toEqual(['google', 'google'])
    })

    it('spares the feeds of the media of Russia when the option is on, as the sites are', async () => {
      const russian: OutletsOfBots = {
        activeOf: () => Promise.resolve([{ domain: 'lenta.ru', feedUrl: 'https://lenta.ru/rss' }])
      }

      expect(await linksOf({ ...configured(google), leaveOutRussia: true }, russian)).toEqual([])
    })
  })
})
