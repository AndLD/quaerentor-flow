import { SearchFailed } from '../../../../../src/search/application/search-failed.js'
import type { RssFeed } from '../../../../../src/search/domain/news-source.js'
import { createTimeWindow } from '@quaerentor/kernel'
import { RssFeedsSearcher } from '../../../../../src/search/infrastructure/rss/rss-feeds-searcher.js'
import { createOutletFeedStub, fixtureReply, OutletFeedRoute } from '../../../../support/search/stubs/replay-stub.js'
import { StubServer, type RecordedRequest, type StubReply } from '../../../../support/search/stubs/stub-server.js'

/** A server that answers no request until it closes. */
class SilentStub extends StubServer {
  protected override handle(_request: RecordedRequest, closing: AbortSignal): Promise<StubReply> {
    return new Promise((resolve) => {
      closing.addEventListener('abort', () => {
        resolve({ status: 503, body: {} })
      })
    })
  }
}

const day = createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-02T00:00:00Z'))
const nextDay = createTimeWindow(new Date('2026-12-02T00:00:00Z'), new Date('2026-12-03T00:00:00Z'))
const ECONOMY = ['НБУ', 'курс гривні', 'пенсії']
const ARMY = ['ЗСУ', 'мобілізація']

describe('RssFeedsSearcher', () => {
  const stub = createOutletFeedStub()
  const failed: string[] = []
  let feeds: RssFeed[]
  let searcher: RssFeedsSearcher

  const searcherOf = (of: readonly RssFeed[], requestTimeoutMs?: number): RssFeedsSearcher =>
    new RssFeedsSearcher({
      feeds: of,
      onFeedFailed: (feed, reason) => {
        failed.push(`${feed.domain}: ${reason}`)
      },
      ...(requestTimeoutMs !== undefined && { requestTimeoutMs })
    })

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    failed.length = 0
    feeds = [
      { domain: 'news.example.ua', url: `${stub.url}/rss/` },
      { domain: 'media.example.ua', url: `${stub.url}/atom.xml` }
    ]
    searcher = searcherOf(feeds)
  })

  it('reads every feed once a run, and gives each query the news of the window that has one of its terms, newest first', async () => {
    const economy = await searcher.search('курс гривні НБУ', day, ECONOMY)
    const army = await searcher.search('ЗСУ мобілізація', day, ARMY)

    expect(economy.map(({ link, finder }) => `${finder ?? ''} ${link}`)).toEqual([
      'rss:news.example.ua https://news.example.ua/news/2026/12/01/7500002/',
      'rss:news.example.ua https://news.example.ua/news/2026/12/01/7500001/',
      'rss:media.example.ua https://media.example.ua/articles/1'
    ])
    expect(army.map(({ link }) => link)).toEqual([
      'https://media.example.ua/articles/2',
      'https://news.example.ua/news/2026/12/01/7500003/'
    ])
    expect(stub.requestsOf(OutletFeedRoute.Rss)).toHaveLength(1)
    expect(stub.requestsOf(OutletFeedRoute.Atom)).toHaveLength(1)
    expect(stub.requestsOf(OutletFeedRoute.Rss)[0]?.headers.accept).toBe(
      'application/rss+xml, application/atom+xml, application/xml, text/xml'
    )
  })

  it('reads the feeds again for the window of the next run', async () => {
    await searcher.search('НБУ', day, ECONOMY)
    expect(await searcher.search('НБУ', nextDay, ECONOMY)).toEqual([])

    expect(stub.requestsOf(OutletFeedRoute.Rss)).toHaveLength(2)
  })

  it('reads the feeds of the active outlets the runs found beside the owner’s (task 8.5)', async () => {
    const withOutlets = new RssFeedsSearcher({
      feeds: [feeds[0] as RssFeed],
      outlets: { feeds: (owner) => Promise.resolve([...owner, feeds[1] as RssFeed]) },
      onFeedFailed: () => undefined
    })

    const news = await withOutlets.search('курс гривні НБУ', day, ECONOMY)

    expect(news.map(({ finder }) => finder)).toEqual([
      'rss:news.example.ua',
      'rss:news.example.ua',
      'rss:media.example.ua'
    ])
  })

  it('reads a feed that several outlets name once a run (I-21)', async () => {
    const shared = searcherOf([...feeds, { domain: 'second.example.ua', url: `${stub.url}/rss/` }])

    const news = await shared.search('курс гривні НБУ', day, ECONOMY)

    expect(stub.requestsOf(OutletFeedRoute.Rss)).toHaveLength(1)
    expect(news.map(({ finder }) => finder)).not.toContain('rss:second.example.ua')
  })

  it('finds nothing with no feed, and asks nothing', async () => {
    expect(await searcherOf([]).search('НБУ', day, ECONOMY)).toEqual([])
    expect(stub.requests).toHaveLength(0)
  })

  it.each([
    [
      'a status of failure',
      { status: 503, body: 'Unavailable', contentType: 'text/plain' },
      'the feed answered with status 503'
    ],
    [
      'a page instead of the feed',
      fixtureReply('google-news/page.html'),
      'the feed answered with a text that is not a feed: it has no <rss> or <feed> element'
    ],
    [
      'a feed cut short',
      fixtureReply('google-news/feed-cut.xml'),
      'the feed answered with a text that is not a feed: it ends before its channel does'
    ]
  ])('leaves out a feed that answers with %s, reports it and keeps the others', async (_case, reply, reason) => {
    stub.queueReply(OutletFeedRoute.Rss, reply)

    const news = await searcher.search('курс гривні НБУ', day, ECONOMY)

    expect(news.map(({ finder }) => finder)).toEqual(['rss:media.example.ua'])
    expect(failed).toEqual([`news.example.ua: ${reason}`])
  })

  it('fails the source when every feed fails, with the reason of each', async () => {
    const unreachable = searcherOf([{ domain: 'news.example.ua', url: 'http://127.0.0.1:1/rss/' }])

    await expect(unreachable.search('НБУ', day, ECONOMY)).rejects.toMatchObject({
      name: SearchFailed.name,
      reason: 'every feed failed: news.example.ua: the feed could not be reached'
    })
  })

  it('leaves out a feed that does not answer in time', async () => {
    const silent = await new SilentStub().start()
    try {
      const slow = searcherOf([{ domain: 'slow.example.ua', url: `${silent.url}/rss/` }, ...feeds], 50)

      expect(await slow.search('НБУ', day, ECONOMY)).toHaveLength(3)
      expect(failed).toEqual(['slow.example.ua: the feed did not answer in time'])
    } finally {
      await silent.stop()
    }
  })
})
