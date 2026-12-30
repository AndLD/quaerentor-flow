import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { createTimeWindow } from '@quaerentor/kernel'
import { DataRequests } from '../../../../../src/search/application/data-requests.js'
import { OutsideDoor, UNOBSERVED } from '../../../../../src/search/application/outside-door.js'
import { SearchFailed } from '../../../../../src/search/application/search-failed.js'
import { NO_LIMIT } from '../../../../../src/search/domain/outside-limit.js'
import { HtmlPageReader } from '../../../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from '../../../../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import { operatorStubOf } from '../../../../../src/search/infrastructure/data-requests/operator-stub.js'
import { BuiltInTransport, OnlyTransport } from '../../../../../src/search/infrastructure/outside/built-in-transport.js'
import { tavilyDoorSend } from '../../../../../src/search/infrastructure/tavily/tavily-door-send.js'
import {
  TavilySearcher,
  type TavilySearcherOptions
} from '../../../../../src/search/infrastructure/tavily/tavily-searcher.js'
import { InMemoryTurns } from '../../../../../src/queue/index.js'
import { createTavilyStub, readFixture, TavilyRoute } from '../../../../support/search/stubs/replay-stub.js'
import { StubServer, type RecordedRequest, type StubReply } from '../../../../support/search/stubs/stub-server.js'

const window = createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T12:00:00Z'))
const QUERY = 'енергетика відключення світла Україна'
const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

describe('TavilySearcher, through the door and the guarded request of the service', () => {
  const stub = createTavilyStub()
  const sleeps: number[] = []
  let now = 0

  /** The search of an address of Tavily that the operator gave over plain HTTP on this machine, sent by the door as it is on the service, with a virtual clock. */
  const searcherOf = (
    apiUrl: string,
    options: Omit<TavilySearcherOptions, 'apiKey' | 'apiUrl' | 'fetch'> = {}
  ): TavilySearcher => {
    const requests = new DataRequests(
      new HttpsGuardedFetcher(),
      { anyBlocked: () => Promise.resolve(false) },
      new HtmlPageReader(),
      silent,
      { record: () => Promise.resolve() },
      operatorStubOf(apiUrl)
    )
    const door = new OutsideDoor({
      limits: { limitOf: () => Promise.resolve(NO_LIMIT) },
      turns: new InMemoryTurns(),
      choice: new OnlyTransport(new BuiltInTransport(requests)),
      observer: UNOBSERVED,
      now: () => now,
      sleep: (ms) => {
        sleeps.push(ms)
        now += ms
        return Promise.resolve()
      },
      chance: () => 0.5
    })
    return new TavilySearcher({ apiKey: 'tvly-test-key', apiUrl, fetch: tavilyDoorSend(door), ...options })
  }
  let searcher: TavilySearcher

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    sleeps.length = 0
    now = 0
    searcher = searcherOf(stub.url)
  })


  it('asks for the news of the window and returns the candidates inside it', async () => {
    stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })

    const candidates = await searcher.search(QUERY, window)

    expect(candidates).toEqual([
      {
        title: 'Уряд ухвалив зміни до податкового кодексу',
        link: 'https://news.example.ua/2026/12/01/tax-code',
        source: 'news.example.ua',
        summary: 'Приклад новини з фікстури: уряд ухвалив зміни до податкового кодексу.',
        publishedAt: new Date('2026-12-01T09:30:00Z')
      }
    ])
    const [request] = stub.requestsOf(TavilyRoute.Search)
    expect(request?.headers.authorization).toBe('Bearer tvly-test-key')
    expect(request?.body).toEqual({
      query: QUERY,
      topic: 'news',
      search_depth: 'basic',
      max_results: 20,
      start_date: '2026-12-01',
      end_date: '2026-12-02',
      include_answer: false,
      include_raw_content: false
    })
  })

  describe("with the owner's outlets and language (issue I-9)", () => {
    const narrowed = (options: Pick<TavilySearcherOptions, 'domains' | 'language'>): TavilySearcher =>
      searcherOf(stub.url, options)

    const bodyOf = async (searcher: TavilySearcher): Promise<Record<string, unknown>> => {
      stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })
      await searcher.search(QUERY, window)
      const [request] = stub.requestsOf(TavilyRoute.Search)
      return request?.body as Record<string, unknown>
    }

    it('sends the outlets and the strict language', async () => {
      const body = await bodyOf(
        narrowed({ domains: ['pravda.com.ua', 'suspilne.media'], language: { code: 'uk', strict: true } })
      )
      expect(body).toMatchObject({
        include_domains: ['pravda.com.ua', 'suspilne.media'],
        include_domains_mode: 'prefer',
        language: 'uk',
        filter_by_language: true
      })
    })

    it('sends a preferred language without the filter', async () => {
      const body = await bodyOf(narrowed({ language: { code: 'uk', strict: false } }))
      expect(body).toMatchObject({ language: 'uk' })
      expect(body).not.toHaveProperty('filter_by_language')
    })

    it('sends no outlets for an empty list, which is valid, and no language when none is set', async () => {
      const body = await bodyOf(narrowed({ domains: [] }))
      expect(body).not.toHaveProperty('include_domains')
      expect(body).not.toHaveProperty('include_domains_mode')
      expect(body).not.toHaveProperty('language')
      expect(body).not.toHaveProperty('filter_by_language')
    })
  })

  it('prefers the owner’s outlets with the active outlets the runs found, read once a run (task 8.5)', async () => {
    const asked: (readonly string[])[] = []
    const searcher = searcherOf(stub.url, {
      domains: ['pravda.com.ua'],
      outlets: {
        domains: (owner) => {
          asked.push(owner)
          return Promise.resolve([...owner, 'nv.ua'])
        }
      }
    })
    const nextWindow = { from: window.to, to: new Date(window.to.getTime() + 24 * 60 * 60 * 1000) }
    for (const searched of [window, window, nextWindow]) {
      stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })
      await searcher.search(QUERY, searched)
    }

    const bodies = stub.requestsOf(TavilyRoute.Search).map((request) => request.body as Record<string, unknown>)
    expect(bodies.map((body) => [body['include_domains'], body['include_domains_mode']])).toEqual([
      [['pravda.com.ua', 'nv.ua'], 'prefer'],
      [['pravda.com.ua', 'nv.ua'], 'prefer'],
      [['pravda.com.ua', 'nv.ua'], 'prefer']
    ])
    expect(asked).toEqual([['pravda.com.ua'], ['pravda.com.ua']])
  })

  it('tries a rate-limited request again: the source is paused for 30 seconds, then 2 minutes', async () => {
    stub.queueReply(TavilyRoute.Search, { status: 429, body: { detail: 'rate limit' } })
    stub.queueReply(TavilyRoute.Search, { status: 429, body: { detail: 'rate limit' } })
    stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })

    await expect(searcher.search(QUERY, window)).resolves.toHaveLength(1)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(3)
    expect(now).toBeGreaterThanOrEqual(150_000)
  })

  it('gives a rate-limited request up after its three tries', async () => {
    for (let i = 0; i < 3; i++) {
      stub.queueReply(TavilyRoute.Search, { status: 429, body: { detail: 'rate limit' } })
    }

    await expect(searcher.search(QUERY, window)).rejects.toThrow(SearchFailed)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(3)
  })

  it.each([408, 500, 502, 503, 504])('tries again after a transient status %i', async (status) => {
    stub.queueReply(TavilyRoute.Search, { status, body: { detail: 'unavailable' } })
    stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })

    await expect(searcher.search(QUERY, window)).resolves.toHaveLength(1)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(2)
    expect(sleeps).toEqual([2000])
  })

  it('fails with SearchFailed after three unavailable tries', async () => {
    for (let i = 0; i < 3; i++) {
      stub.queueReply(TavilyRoute.Search, { status: 503, body: { detail: 'unavailable' } })
    }

    const failure: unknown = await searcher.search(QUERY, window).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(SearchFailed)
    expect((failure as SearchFailed).message).toMatch(/status 503/)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(3)
    expect(sleeps).toEqual([2000, 8000])
  })

  it('does not try a bad request again', async () => {
    stub.queueReply(TavilyRoute.Search, { status: 400, body: { detail: 'bad query' } })

    await expect(searcher.search(QUERY, window)).rejects.toThrow(/status 400/)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(1)
    expect(sleeps).toEqual([])
  })

  it('fails at once on any other error status, without the key in the message', async () => {
    stub.queueReply(TavilyRoute.Search, { status: 401, body: { detail: 'bad key' } })

    const failure: unknown = await searcher.search(QUERY, window).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(SearchFailed)
    expect((failure as SearchFailed).message).toContain('401')
    expect((failure as SearchFailed).message).not.toContain('tvly-test-key')
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(1)
  })

  it.each([432, 433])('tells a key that is spent (%i) as it is told now, and does not try it again', async (status) => {
    stub.queueReply(TavilyRoute.Search, { status, body: { detail: 'limit' } })
    const found: string[] = []
    const spent = searcherOf(stub.url, {
      keyFound: (state) => {
        found.push(state)
        return Promise.resolve()
      }
    })

    await expect(spent.search(QUERY, window)).rejects.toThrow(new RegExp(`status ${String(status)}`))
    expect(found).toEqual(['quota_used_up'])
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(1)
    expect(sleeps).toEqual([])
  })

  it('fails on an answer of an unexpected shape', async () => {
    stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-malformed.json' })

    await expect(searcher.search(QUERY, window)).rejects.toThrow(/unexpected shape/)
  })

  it('fails when the answer is not JSON', async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' }).end('<html>maintenance</html>')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = server.address() as AddressInfo
      const plain = searcherOf(`http://127.0.0.1:${String(port)}`)
      await expect(plain.search(QUERY, window)).rejects.toThrow(/not JSON/)
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })

  it('fails when the service cannot be reached, after the tries of a lost connection', async () => {
    const unreachable = searcherOf('http://127.0.0.1:1')
    await expect(unreachable.search(QUERY, window)).rejects.toThrow(/could not be reached/)
    expect(sleeps).toEqual([2000, 8000])
  })

  it('refuses an address over plain HTTP that is not the operator\'s own stub', async () => {
    const elsewhere = new TavilySearcher({
      apiKey: 'k',
      apiUrl: 'http://tavily.example',
      fetch: tavilyDoorSend(
        new OutsideDoor({
          limits: { limitOf: () => Promise.resolve(NO_LIMIT) },
          turns: new InMemoryTurns(),
          choice: new OnlyTransport(
            new BuiltInTransport(
              new DataRequests(
                new HttpsGuardedFetcher(),
                { anyBlocked: () => Promise.resolve(false) },
                new HtmlPageReader(),
                silent,
                { record: () => Promise.resolve() },
                operatorStubOf(stub.url)
              )
            )
          ),
          observer: UNOBSERVED
        })
      )
    })
    await expect(elsewhere.search(QUERY, window)).rejects.toThrow(/could not be reached/)
    expect(stub.requests).toHaveLength(0)
  })

  it('tries again when the service does not answer in time', async () => {
    // The first request is not answered until the client gives up: the time of the request is the searcher's own, and the door tries again
    const slow = new SlowThenFixtureStub()
    await slow.start()
    try {
      const impatient = searcherOf(slow.url, { requestTimeoutMs: 100 })
      await expect(impatient.search(QUERY, window)).resolves.toHaveLength(1)
      expect(slow.requests).toHaveLength(2)
    } finally {
      await slow.stop()
    }
  })
})

/** Does not answer the first request until the client gives up, then answers with the fixture. */
class SlowThenFixtureStub extends StubServer {
  protected override async handle(request: RecordedRequest, closing: AbortSignal): Promise<StubReply> {
    if (this.requests.indexOf(request) === 0) {
      await new Promise<void>((resolve) => {
        closing.addEventListener(
          'abort',
          () => {
            resolve()
          },
          { once: true }
        )
      })
    }
    return { status: 200, body: readFixture('tavily/search-news.json') }
  }
}
