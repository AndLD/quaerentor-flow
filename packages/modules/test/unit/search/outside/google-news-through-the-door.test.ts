import { createTimeWindow } from '@quaerentor/kernel'
import { OutsideDoor, UNOBSERVED } from '../../../../src/search/application/outside-door.js'
import type { SourceSettings } from '../../../../src/search/domain/source-settings.js'
import { GOOGLE_NEWS_SOURCE, NO_LIMIT, type SourceLimit } from '../../../../src/search/domain/outside-limit.js'
import { BuiltInTransport, OnlyTransport } from '../../../../src/search/infrastructure/outside/built-in-transport.js'
import { HttpSearchers, GOOGLE_NEWS_TURN_WAIT_MS } from '../../../../src/search/infrastructure/http-searchers.js'
import { InMemoryTurns } from '../../../../src/queue/index.js'
import { noActiveOutlets } from '../../../support/search/no-outlets.js'
import { ownerConfiguration } from '../../../support/owner-configuration.js'

const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const EMPTY_FEED = '<?xml version="1.0"?><rss version="2.0"><channel><title>news</title></channel></rss>'
const DAY = createTimeWindow(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-05T00:00:00Z'))

describe('the searches that go through the door of the outside sources', () => {
  const [, google, rss] = ownerConfiguration.sources.sources as SourceSettings[]
  const asked: string[] = []
  const sleeps: number[] = []
  const sent: string[] = []
  let now: number
  let limits: Record<string, SourceLimit>
  let searchers: HttpSearchers

  const wire = (): HttpSearchers => {
    const door = new OutsideDoor({
      limits: {
        limitOf: (source) => {
          asked.push(source)
          return Promise.resolve(limits[source] ?? NO_LIMIT)
        }
      },
      turns: new InMemoryTurns(),
      choice: new OnlyTransport(
        new BuiltInTransport({
          fetch: ({ url }) => {
            sent.push(url)
            return Promise.resolve({ status: 200, contentType: 'text/xml', body: EMPTY_FEED })
          }
        })
      ),
      observer: UNOBSERVED,
      now: () => now,
      sleep: (ms) => {
        sleeps.push(ms)
        now += ms
        return Promise.resolve()
      },
      chance: () => 0.5
    })
    return new HttpSearchers('https://api.tavily.com', door, silent)
  }

  beforeEach(() => {
    asked.length = 0
    sleeps.length = 0
    sent.length = 0
    now = 1_000_000
    limits = { [GOOGLE_NEWS_SOURCE]: { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } } }
    searchers = wire()
  })

  it('send Google News’ requests through it, 2 to 3 seconds apart by the limit of the service and not by the bot’s settings', async () => {
    const searcher = searchers.searcherOf(
      { ...(google as SourceSettings), requestSpacingMs: 0 } as SourceSettings,
      null,
      noActiveOutlets
    )

    await searcher.search('first', DAY, [])
    await searcher.search('second', DAY, [])
    await searcher.search('third', DAY, [])

    // The limit is read at each ask for the turn, so that a change of an admin works from the next
    expect(new Set(asked)).toEqual(new Set([GOOGLE_NEWS_SOURCE]))
    expect(sent).toHaveLength(3)
    // A pause of 2.5 s (the middle of the range) is held between the requests, and none before the first
    expect(sleeps.reduce((sum, ms) => sum + ms, 0)).toBeGreaterThanOrEqual(5000)
    expect(sleeps.every((ms) => ms <= 1000)).toBe(true)
  })

  it('count a bot whose Google News source asks another address by the host it asks, so that it takes none of Google News’ turns', async () => {
    const searcher = searchers.searcherOf(
      { ...(google as SourceSettings), url: 'https://my-host.example/rss/search' } as SourceSettings,
      null,
      noActiveOutlets
    )

    await searcher.search('first', DAY, [])
    await searcher.search('second', DAY, [])

    expect(new Set(asked)).toEqual(new Set(['my-host.example']))
    expect(sleeps).toEqual([])
  })

  it('send a bot’s own feeds through it, each to the source of its host, with a tally for the run that adds the hosts up', async () => {
    const searcher = searchers.searcherOf(rss as SourceSettings, null, noActiveOutlets)

    await searcher.search('anything', DAY, [])

    const hosts = new Set(
      (rss as unknown as { feeds: { url: string }[] }).feeds.map(({ url }) => new URL(url).hostname)
    )
    expect(new Set(asked)).toEqual(hosts)
    expect(sent).toHaveLength(hosts.size)
    expect(searcher.tally?.source).toBe('feeds')
  })

  it('send Tavily’s searches through it, as the source `tavily`', async () => {
    const [tavily] = ownerConfiguration.sources.sources as SourceSettings[]
    const searcher = searchers.searcherOf(tavily as SourceSettings, 'a-key', noActiveOutlets)

    // The stub answers a feed, which is no answer of Tavily: the search fails, after the request has gone through the door
    await expect(searcher.search('anything', DAY, [])).rejects.toThrow()

    expect(new Set(asked)).toEqual(new Set(['tavily']))
    expect(sent).toHaveLength(1)
    expect(searcher.tally?.source).toBe('tavily')
  })

  it('wait for the turn longer than a run waits for anything else, since a search that comes late is not lost', () => {
    expect(GOOGLE_NEWS_TURN_WAIT_MS).toBeGreaterThanOrEqual(10 * 60 * 1000)
  })
})
