import { MemoryBotKeys } from '../../../support/memory-bot-keys.js'
import { RunKeys, SERVICE_KEY_HELD } from '../../../../src/service-keys/index.js'
import { keysAre } from '../../../support/key-check.js'
import type { BotConfiguration } from '@quaerentor/contracts'
import { type FoundItems, type Logger, RUN_TRIGGER } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../../../src/accounts/index.js'
import { BotSources } from '../../../../src/search/application/bot-sources.js'
import type { ItemSearcher } from '../../../../src/search/application/item-searcher.js'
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
})
