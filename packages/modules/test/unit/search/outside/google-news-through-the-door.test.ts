import { createTimeWindow } from '@quaerentor/kernel'
import { OutsideDoor, UNOBSERVED } from '../../../../src/search/application/outside-door.js'
import type { FeedReader } from '../../../../src/search/application/feed-reader.js'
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

  const wire = (feeds: FeedReader): HttpSearchers => {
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
    return new HttpSearchers('https://api.tavily.com', feeds, door, silent)
  }

  beforeEach(() => {
    asked.length = 0
    sleeps.length = 0
    sent.length = 0
    now = 1_000_000
    limits = { [GOOGLE_NEWS_SOURCE]: { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } } }
    searchers = wire({ read: () => Promise.resolve(EMPTY_FEED) })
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

  it('let a bot’s own feeds and Tavily go around it, until 28.3 moves them', async () => {
    await searchers.searcherOf(rss as SourceSettings, null, noActiveOutlets).search('anything', DAY, [])

    expect(asked).toEqual([])
    expect(sent).toEqual([])
  })

  it('wait for the turn longer than a run waits for anything else, since a search that comes late is not lost', () => {
    expect(GOOGLE_NEWS_TURN_WAIT_MS).toBeGreaterThanOrEqual(10 * 60 * 1000)
  })
})
