import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createTimeWindow, type FoundItems } from '@quaerentor/kernel'
import { OutsideDoor, UNOBSERVED } from '../../../../src/search/application/outside-door.js'
import type { ItemSearcher } from '../../../../src/search/application/item-searcher.js'
import { RunSources } from '../../../../src/search/application/run-sources.js'
import {
  BING_NEWS_SOURCE,
  DEFAULT_LIMITS,
  GOOGLE_NEWS_SOURCE,
  NO_LIMIT,
  sourceOfAddress,
  type SourceLimit
} from '../../../../src/search/domain/outside-limit.js'
import { SourceKind, type SourceSettings } from '../../../../src/search/domain/source-settings.js'
import { BuiltInTransport, OnlyTransport } from '../../../../src/search/infrastructure/outside/built-in-transport.js'
import { HttpSearchers } from '../../../../src/search/infrastructure/http-searchers.js'
import { InMemoryTurns } from '../../../../src/queue/index.js'
import { aSource } from '../../../support/search/builders/source.js'
import { noActiveOutlets } from '../../../support/search/no-outlets.js'

const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const FEED = readFileSync(join(import.meta.dirname, '../../../fixtures/bing-news/feed.xml'), 'utf8')
const DAY = createTimeWindow(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-05T00:00:00Z'))

const bing: SourceSettings = {
  id: 'bing-news',
  kind: SourceKind.BingNewsRss,
  enabled: true,
  maxCandidates: 30,
  searchesPerRun: 4,
  market: 'uk-UA',
  url: 'https://www.bing.com/news/search'
}

describe('Bing News, read through the door of the outside sources', () => {
  const asked: string[] = []
  const sleeps: number[] = []
  const sent: string[] = []
  let now: number
  let answer: { status: number; body: string }
  let limits: Record<string, SourceLimit>
  let searchers: HttpSearchers

  beforeEach(() => {
    asked.length = 0
    sleeps.length = 0
    sent.length = 0
    now = 1_000_000
    answer = { status: 200, body: FEED }
    limits = { ...DEFAULT_LIMITS }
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
            return Promise.resolve({ status: answer.status, contentType: 'application/xml', body: answer.body })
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
    searchers = new HttpSearchers('https://api.tavily.com', door, silent)
  })

  it('is a source with a name of its own, whose limit by default is that of Google News: 2 to 3 seconds', () => {
    expect(sourceOfAddress('https://www.bing.com/news/search?q=x&format=rss')).toBe(BING_NEWS_SOURCE)
    expect(sourceOfAddress('https://news.google.com/rss/search?q=x')).toBe(GOOGLE_NEWS_SOURCE)
    expect(DEFAULT_LIMITS[BING_NEWS_SOURCE]).toEqual(DEFAULT_LIMITS[GOOGLE_NEWS_SOURCE])
    expect(DEFAULT_LIMITS[BING_NEWS_SOURCE]?.pause).toEqual({ fromMs: 2000, toMs: 3000 })
  })

  it('sends each search through it as the source `bing-news`, 2 to 3 seconds apart, and hands its tally to the run', async () => {
    const searcher = searchers.searcherOf(bing, null, noActiveOutlets)

    await searcher.search('first', DAY, [])
    await searcher.search('second', DAY, [])
    await searcher.search('third', DAY, [])

    expect(new Set(asked)).toEqual(new Set([BING_NEWS_SOURCE]))
    expect(sent).toHaveLength(3)
    expect(sleeps.reduce((sum, ms) => sum + ms, 0)).toBeGreaterThanOrEqual(5000)
    expect(searcher.tally?.source).toBe(BING_NEWS_SOURCE)
    expect(new URL(sent[0] ?? '').searchParams.get('setmkt')).toBe('uk-UA')
  })

  it('takes the turns of the host it asks when a bot’s source names another address, none of Bing’s', async () => {
    const searcher = searchers.searcherOf(
      { ...bing, url: 'https://my-host.example/news/search' },
      null,
      noActiveOutlets
    )

    await searcher.search('first', DAY, [])

    expect(new Set(asked)).toEqual(new Set(['my-host.example']))
  })

  it('finds the news of a run with Bing News alone, each with the article’s address and none of Bing’s', async () => {
    const run = new RunSources(
      [{ settings: bing, searcher: searchers.searcherOf(bing, null, noActiveOutlets) }],
      1,
      [],
      {
        info: () => undefined,
        warn: () => undefined
      }
    )

    const found = await run.search('budget', DAY)

    expect(found.map(({ link, foundBy }) => [link, foundBy])).toEqual([
      ['https://www.msn.com/uk-ua/news/other/parlament-rozglyanuv-zakon/ar-AA1abcde', ['bing-news']],
      ['https://www.example.ua/news/budget-2027/?utm_source=bing', ['bing-news']]
    ])
  })

  it('takes the same article once when another source finds it too, and says that both found it', async () => {
    const other: ItemSearcher = {
      search: (): Promise<FoundItems[]> =>
        Promise.resolve([
          {
            title: 'Уряд ухвалив зміни до бюджету',
            // The same page by the other form that an address takes: no `www.`, another tracking parameter
            link: 'https://example.ua/news/budget-2027?utm_medium=feed',
            source: 'example.ua',
            summary: '',
            publishedAt: new Date('2026-12-04T10:00:00Z')
          }
        ])
    }
    const run = new RunSources(
      [aSource(other, 'tavily'), { settings: bing, searcher: searchers.searcherOf(bing, null, noActiveOutlets) }],
      1,
      [],
      { info: () => undefined, warn: () => undefined }
    )

    const found = await run.search('budget', DAY)

    expect(found).toHaveLength(2)
    expect(found.find(({ link }) => link.includes('budget-2027'))?.foundBy).toEqual(['tavily', 'bing-news'])
  })

  it('leaves the other source of the run alone when its own search fails, as a source that ends', async () => {
    answer = { status: 403, body: 'no' }
    const other: ItemSearcher = { search: () => Promise.resolve([]) }
    const log = { info: () => undefined, warn: () => undefined }
    const run = new RunSources(
      [aSource(other, 'tavily'), { settings: bing, searcher: searchers.searcherOf(bing, null, noActiveOutlets) }],
      1,
      [],
      log
    )

    await expect(run.search('budget', DAY)).resolves.toEqual([])
    expect(run.work().find(({ sourceId }) => sourceId === 'bing-news')?.leftOut).toBe(1)
  })
})
