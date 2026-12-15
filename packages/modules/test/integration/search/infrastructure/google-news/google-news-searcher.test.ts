import { SearchFailed } from '../../../../../src/search/application/search-failed.js'
import { createTimeWindow } from '@quaerentor/kernel'
import { GoogleNewsSearcher } from '../../../../../src/search/infrastructure/google-news/google-news-searcher.js'
import { createGoogleNewsStub, fixtureReply, GoogleNewsRoute } from '../../../../support/search/stubs/replay-stub.js'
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

const day = createTimeWindow(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-05T00:00:00Z'))
const QUERY = 'мобілізація ТЦК'
const EDITION = { hl: 'uk', gl: 'UA', ceid: 'UA:uk' }

describe('GoogleNewsSearcher', () => {
  const stub = createGoogleNewsStub()
  const sleeps: number[] = []
  let now: number
  let searcher: GoogleNewsSearcher

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    sleeps.length = 0
    now = 1_000_000
    searcher = new GoogleNewsSearcher({
      url: `${stub.url}/rss/search`,
      edition: EDITION,
      requestSpacingMs: 2000,
      now: () => now,
      sleep: (ms) => {
        sleeps.push(ms)
        now += ms
        return Promise.resolve()
      }
    })
  })

  it('asks for the query of the window’s days in the owner’s edition, and returns the news of the window', async () => {
    const news = await searcher.search(QUERY, day)

    const [request] = stub.requestsOf(GoogleNewsRoute.Search)
    expect(request?.query).toEqual({ q: `${QUERY} when:1d`, hl: 'uk', gl: 'UA', ceid: 'UA:uk' })
    expect(request?.headers.accept).toBe('application/rss+xml, application/xml')
    expect(news).toHaveLength(6)
    expect(news[0]).toMatchObject({ source: 'firtka.if.ua', summary: '' })
  })

  it('spaces its requests: one that comes too soon waits for the rest of the spacing, a later one does not wait', async () => {
    await searcher.search(QUERY, day)
    now += 500
    await searcher.search(QUERY, day)
    now += 5000
    await searcher.search(QUERY, day)

    expect(sleeps).toEqual([1500])
    expect(stub.requestsOf(GoogleNewsRoute.Search)).toHaveLength(3)
  })

  it.each([
    [
      'a status of failure',
      { status: 503, body: 'Unavailable', contentType: 'text/plain' },
      'Google News answered with status 503'
    ],
    [
      'a page instead of the feed',
      fixtureReply('google-news/page.html'),
      'Google News answered with a text that is not a feed: it has no <rss> element'
    ],
    [
      'a feed cut short',
      fixtureReply('google-news/feed-cut.xml'),
      'Google News answered with a text that is not a feed: it ends before its channel does'
    ]
  ])('fails the search on %s, after one request', async (_case, reply, reason) => {
    stub.queueReply(GoogleNewsRoute.Search, reply)

    await expect(searcher.search(QUERY, day)).rejects.toMatchObject({ name: SearchFailed.name, reason })
    expect(stub.requestsOf(GoogleNewsRoute.Search)).toHaveLength(1)
  })

  it('fails the search when Google News cannot be reached', async () => {
    const unreachable = new GoogleNewsSearcher({
      url: 'http://127.0.0.1:1/rss/search',
      edition: EDITION,
      requestSpacingMs: 0
    })
    await expect(unreachable.search(QUERY, day)).rejects.toMatchObject({
      name: SearchFailed.name,
      reason: 'Google News could not be reached'
    })
  })

  it('fails the search when Google News does not answer in time', async () => {
    const silent = await new SilentStub().start()
    const slow = new GoogleNewsSearcher({
      url: `${silent.url}/rss/search`,
      edition: EDITION,
      requestSpacingMs: 0,
      requestTimeoutMs: 50
    })
    try {
      await expect(slow.search(QUERY, day)).rejects.toMatchObject({
        name: SearchFailed.name,
        reason: 'Google News did not answer in time'
      })
    } finally {
      await silent.stop()
    }
  })
})
