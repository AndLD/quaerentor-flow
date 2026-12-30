import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'

import { createTimeWindow } from '@quaerentor/kernel'
import { DataRequests } from '../../../../../src/search/application/data-requests.js'
import { FeedUnread, type FeedReader } from '../../../../../src/search/application/feed-reader.js'
import { SearchFailed } from '../../../../../src/search/application/search-failed.js'
import { BingNewsSearcher } from '../../../../../src/search/infrastructure/bing-news/bing-news-searcher.js'
import { HtmlPageReader } from '../../../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from '../../../../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import { GuardedFeedReader } from '../../../../../src/search/infrastructure/rss/guarded-feed-reader.js'

const FIXTURES = join(import.meta.dirname, '../../../../fixtures/bing-news')
const fixture = (name: string): string => readFileSync(join(FIXTURES, name), 'utf8')

/** Reads the stub over plain HTTP on this machine, which the guarded reader never does; the guards have their own tests below. */
const stubReader: FeedReader = {
  async read(address) {
    const response = await fetch(address)
    if (!response.ok) throw new FeedUnread(`the stub answered ${String(response.status)}`)
    return response.text()
  }
}

const guardedReader = new GuardedFeedReader(
  new DataRequests(
    new HttpsGuardedFetcher(),
    { anyBlocked: () => Promise.resolve(false) },
    new HtmlPageReader(),
    { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined },
    { record: () => Promise.resolve() }
  )
)

const day = createTimeWindow(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-05T00:00:00Z'))
const QUERY = 'мобілізація ТЦК'

describe('BingNewsSearcher', () => {
  const asked: {
    path: string
    query: Record<string, string>
    headers: Record<string, string | string[] | undefined>
  }[] = []
  let reply: { status: number; type: string; body: string }
  let server: Server
  let url: string

  beforeAll(async () => {
    server = createServer((request, response) => {
      const address = new URL(request.url ?? '/', 'http://stub')
      asked.push({ path: address.pathname, query: Object.fromEntries(address.searchParams), headers: request.headers })
      response.writeHead(reply.status, { 'content-type': reply.type })
      response.end(reply.body)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/news/search`
  })

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve))
  })

  beforeEach(() => {
    asked.length = 0
    reply = { status: 200, type: 'application/xml; charset=utf-8', body: fixture('feed.xml') }
  })

  const searcherOf = (reader: FeedReader = stubReader, address = url): BingNewsSearcher =>
    new BingNewsSearcher({ url: address, reader, market: 'uk-UA' })

  it('asks the feed one request a query, with the words of the search, the market and the age, and no key, cookie or account of anyone', async () => {
    const news = await searcherOf().search(QUERY, day)

    expect(asked).toHaveLength(1)
    expect(asked[0]?.path).toBe('/news/search')
    expect(asked[0]?.query).toEqual({ q: QUERY, format: 'rss', setmkt: 'uk-UA', qft: 'interval="7"' })
    expect(Object.keys(asked[0]?.headers ?? {}).filter((name) => /authorization|cookie|api-?key/i.test(name))).toEqual(
      []
    )
    expect(news.map(({ source }) => source)).toEqual(['www.msn.com', 'www.example.ua'])
  })

  it('asks for the week for a window of days', async () => {
    await searcherOf().search(
      QUERY,
      createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-04T00:00:00Z'))
    )
    expect(asked[0]?.query['qft']).toBe('interval="8"')
  })

  it('finds nothing in a feed with no items, without failing', async () => {
    reply = { ...reply, body: '<rss version="2.0"><channel><title>t</title></channel></rss>' }
    await expect(searcherOf().search(QUERY, day)).resolves.toEqual([])
  })

  it.each([
    [
      'a status of failure',
      { status: 503, type: 'text/plain', body: 'Unavailable' },
      'Bing News could not be read: the stub answered 503'
    ],
    [
      'a page instead of the feed',
      { status: 200, type: 'text/html', body: fixture('page.html') },
      'Bing News answered with a text that is not a feed: it has no <rss> element'
    ],
    [
      'a feed cut short',
      { status: 200, type: 'text/xml', body: fixture('feed-cut.xml') },
      'Bing News answered with a text that is not a feed: it ends before its channel does'
    ]
  ])('fails the search on %s, after one request', async (_case, answer, reason) => {
    reply = answer

    await expect(searcherOf().search(QUERY, day)).rejects.toMatchObject({ name: SearchFailed.name, reason })
    expect(asked).toHaveLength(1)
  })

  it('passes on a fault of the code while the feed’s items are read', async () => {
    const from = new Date(day.from)
    from.valueOf = () => {
      throw new TypeError('a fault of the code')
    }

    await expect(searcherOf().search(QUERY, { from, to: day.to })).rejects.toThrow(TypeError)
  })

  it('passes on an error that is not the reader’s', async () => {
    const broken = searcherOf({ read: () => Promise.reject(new Error('a fault of the code')) })
    await expect(broken.search(QUERY, day)).rejects.toThrow('a fault of the code')
  })

  it.each([
    ['a private address', (port: string) => `https://127.0.0.1:${port}/news/search`, 'forbidden-address'],
    ['a name that resolves to one', (port: string) => `https://localhost:${port}/news/search`, 'forbidden-address'],
    ['the metadata address', () => 'https://169.254.169.254/latest/meta-data/', 'forbidden-address'],
    ['an address over plain HTTP', (port: string) => `http://127.0.0.1:${port}/news/search`, 'not-https']
  ])('never asks %s that a bot’s source names', async (_case, addressOf, refusal) => {
    const guarded = searcherOf(guardedReader, addressOf(new URL(url).port))

    await expect(guarded.search(QUERY, day)).rejects.toMatchObject({ name: SearchFailed.name })
    await expect(guarded.search(QUERY, day)).rejects.toThrow(refusal)
    expect(asked).toHaveLength(0)
  })
})
