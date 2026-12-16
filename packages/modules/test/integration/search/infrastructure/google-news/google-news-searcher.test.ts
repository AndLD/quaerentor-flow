import { FeedUnread, type FeedReader } from '../../../../../src/search/application/feed-reader.js'
import { DataRequests } from '../../../../../src/search/application/data-requests.js'
import { HtmlPageReader } from '../../../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from '../../../../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import { GuardedFeedReader } from '../../../../../src/search/infrastructure/rss/guarded-feed-reader.js'
import { SearchFailed } from '../../../../../src/search/application/search-failed.js'
import { createTimeWindow } from '@quaerentor/kernel'
import { GoogleNewsSearcher } from '../../../../../src/search/infrastructure/google-news/google-news-searcher.js'
import { RequestPacer } from '../../../../../src/search/infrastructure/google-news/request-pacer.js'
import { createGoogleNewsStub, fixtureReply, GoogleNewsRoute } from '../../../../support/search/stubs/replay-stub.js'

/** Reads the stub over plain HTTP on this machine, which the guarded reader never does; the guards have their own tests below. */
const stubReader: FeedReader = {
  async read(address) {
    const response = await fetch(address, { headers: { accept: 'application/rss+xml' } })
    if (!response.ok) throw new FeedUnread(`the stub answered ${String(response.status)}`)
    return response.text()
  }
}

/** The reader of the deployed searcher, with no domain on the block list. */
const guardedReader = new GuardedFeedReader(
  new DataRequests(new HttpsGuardedFetcher(), { anyBlocked: () => Promise.resolve(false) }, new HtmlPageReader(), {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined
  })
)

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
      reader: stubReader,
      edition: EDITION,
      requestSpacingMs: 2000,
      pacer: new RequestPacer(
        (ms) => {
          sleeps.push(ms)
          now += ms
          return Promise.resolve()
        },
        () => now
      )
    })
  })

  it('asks for the query of the window’s days in the owner’s edition, and returns the news of the window', async () => {
    const news = await searcher.search(QUERY, day)

    const [request] = stub.requestsOf(GoogleNewsRoute.Search)
    expect(request?.query).toEqual({ q: `${QUERY} when:1d`, hl: 'uk', gl: 'UA', ceid: 'UA:uk' })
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
      'Google News could not be read: the stub answered 503'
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

  it('passes on a fault of the reading of the feed that is not the feed’s', async () => {
    const broken = new GoogleNewsSearcher({
      url: `${stub.url}/rss/search`,
      reader: { read: () => Promise.resolve(undefined as unknown as string) },
      edition: EDITION,
      requestSpacingMs: 0,
      pacer: new RequestPacer()
    })
    await expect(broken.search(QUERY, day)).rejects.toThrow(TypeError)
  })

  it('passes on an error that is not the reader’s', async () => {
    const broken = new GoogleNewsSearcher({
      url: `${stub.url}/rss/search`,
      reader: { read: () => Promise.reject(new Error('a fault of the code')) },
      edition: EDITION,
      requestSpacingMs: 0,
      pacer: new RequestPacer()
    })
    await expect(broken.search(QUERY, day)).rejects.toThrow('a fault of the code')
  })

  it.each([
    ['a private address', (port: string) => `https://127.0.0.1:${port}/rss/search`, 'forbidden-address'],
    ['a name that resolves to one', (port: string) => `https://localhost:${port}/rss/search`, 'forbidden-address'],
    ['the metadata address', () => 'https://169.254.169.254/latest/meta-data/', 'forbidden-address'],
    ['an address over plain HTTP', (port: string) => `http://127.0.0.1:${port}/rss/search`, 'not-https']
  ])('never asks %s that a bot’s source names', async (_case, addressOf, refusal) => {
    const guarded = new GoogleNewsSearcher({
      url: addressOf(new URL(stub.url).port),
      reader: guardedReader,
      edition: EDITION,
      requestSpacingMs: 0,
      pacer: new RequestPacer()
    })

    await expect(guarded.search(QUERY, day)).rejects.toMatchObject({
      name: SearchFailed.name,
      reason: `Google News could not be read: a guard refused the request: ${refusal}`
    })
    expect(stub.requestsOf(GoogleNewsRoute.Search)).toHaveLength(0)
  })
})
