import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { SearchFailed } from '../../../../src/application/errors/search-failed'
import { createTimeWindow } from '../../../../src/domain/time-window'
import {
  TavilyNewsSearcher,
  type TavilyNewsSearcherOptions
} from '../../../../src/infrastructure/tavily/tavily-news-searcher'
import { createTavilyStub, readFixture, TavilyRoute } from '../../../support/stubs/replay-stub'
import { StubServer, type RecordedRequest, type StubReply } from '../../../support/stubs/stub-server'

const window = createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T12:00:00Z'))
const QUERY = 'енергетика відключення світла Україна'

describe('TavilyNewsSearcher', () => {
  const stub = createTavilyStub()
  const sleeps: number[] = []
  let searcher: TavilyNewsSearcher

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    sleeps.length = 0
    searcher = new TavilyNewsSearcher({
      apiKey: 'tvly-test-key',
      apiUrl: stub.url,
      sleep: (ms) => {
        sleeps.push(ms)
        return Promise.resolve()
      }
    })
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
    const narrowed = (options: Pick<TavilyNewsSearcherOptions, 'domains' | 'language'>): TavilyNewsSearcher =>
      new TavilyNewsSearcher({ apiKey: 'tvly-test-key', apiUrl: stub.url, ...options })

    const bodyOf = async (searcher: TavilyNewsSearcher): Promise<Record<string, unknown>> => {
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
    const searcher = new TavilyNewsSearcher({
      apiKey: 'tvly-test-key',
      apiUrl: stub.url,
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

  it('tries a rate-limited request again with a growing wait', async () => {
    stub.queueReply(TavilyRoute.Search, { status: 429, body: { detail: 'rate limit' } })
    stub.queueReply(TavilyRoute.Search, { status: 429, body: { detail: 'rate limit' } })
    stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })

    await expect(searcher.search(QUERY, window)).resolves.toHaveLength(1)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(3)
    expect(sleeps).toEqual([2000, 4000])
  })

  it('waits for real between tries when no sleep is injected', async () => {
    const real = new TavilyNewsSearcher({ apiKey: 'k', apiUrl: stub.url, firstBackoffMs: 5 })
    stub.queueReply(TavilyRoute.Search, { status: 429, body: {} })
    stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })

    await expect(real.search(QUERY, window)).resolves.toHaveLength(1)
  })

  it('fails after four rate-limited tries', async () => {
    for (let i = 0; i < 4; i++) {
      stub.queueReply(TavilyRoute.Search, { status: 429, body: { detail: 'rate limit' } })
    }

    await expect(searcher.search(QUERY, window)).rejects.toThrow(SearchFailed)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(4)
  })

  it.each([408, 500, 502, 503, 504])('tries again after a transient status %i', async (status) => {
    stub.queueReply(TavilyRoute.Search, { status, body: { detail: 'unavailable' } })
    stub.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })

    await expect(searcher.search(QUERY, window)).resolves.toHaveLength(1)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(2)
    expect(sleeps).toEqual([2000])
  })

  it('fails with SearchFailed after four unavailable tries', async () => {
    for (let i = 0; i < 4; i++) {
      stub.queueReply(TavilyRoute.Search, { status: 503, body: { detail: 'unavailable' } })
    }

    const failure: unknown = await searcher.search(QUERY, window).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(SearchFailed)
    expect((failure as SearchFailed).message).toMatch(/status 503, 4 tries made/)
    expect(stub.requestsOf(TavilyRoute.Search)).toHaveLength(4)
    expect(sleeps).toEqual([2000, 4000, 8000])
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
      const plain = new TavilyNewsSearcher({ apiKey: 'k', apiUrl: `http://127.0.0.1:${String(port)}` })
      await expect(plain.search(QUERY, window)).rejects.toThrow(/not JSON/)
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })

  it('fails when the service cannot be reached', async () => {
    const unreachable = new TavilyNewsSearcher({ apiKey: 'k', apiUrl: 'http://127.0.0.1:1' })
    await expect(unreachable.search(QUERY, window)).rejects.toThrow(/could not be reached/)
  })

  it('tries again when the service does not answer in time', async () => {
    // The test drives the time itself: the first call is given up the moment the server has it (the signal the product
    // made is replaced by one that fires a `TimeoutError`), so no limit of the clock depends on the machine.
    const slow = new SlowThenFixtureStub()
    await slow.start()
    const realFetch = fetch
    let first = true
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (!first) return realFetch(input, { ...init, signal: undefined })
      first = false
      const timer = new AbortController()
      void slow
        .waitForRequest(() => true)
        .then(() => {
          timer.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
        })
      return realFetch(input, { ...init, signal: timer.signal })
    })
    try {
      const impatient = new TavilyNewsSearcher({ apiKey: 'k', apiUrl: slow.url, sleep: () => Promise.resolve() })
      await expect(impatient.search(QUERY, window)).resolves.toHaveLength(1)
      expect(slow.requests).toHaveLength(2)
    } finally {
      fetchSpy.mockRestore()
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
