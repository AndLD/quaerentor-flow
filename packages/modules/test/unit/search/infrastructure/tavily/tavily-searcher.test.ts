import { ServiceKeysExhausted } from '@quaerentor/kernel'
import { DataRequestFailed, DataRequestRefused } from '../../../../../src/search/application/guarded-fetcher.js'
import { OutsideTally } from '../../../../../src/search/application/outside-tally.js'
import { SearchFailed } from '../../../../../src/search/application/search-failed.js'
import { DATA_REQUEST_REFUSAL } from '../../../../../src/search/domain/data-request.js'
import { createTimeWindow } from '@quaerentor/kernel'
import { TavilySearcher } from '../../../../../src/search/infrastructure/tavily/tavily-searcher.js'

const window = createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T12:00:00Z'))
const answer = (): Response => Response.json({ results: [] })
const status = (code: number): Response => Response.json({ detail: 'failed' }, { status: code })

describe('TavilySearcher (statuses)', () => {
  const sends: string[] = []
  const searcherOf = (replies: Response[] | (() => Promise<Response>)): TavilySearcher =>
    new TavilySearcher({
      apiKey: 'k',
      apiUrl: 'http://tavily.invalid',
      fetch: (url) => {
        sends.push(url)
        return typeof replies === 'function' ? replies() : Promise.resolve(replies.shift() as Response)
      }
    })

  beforeEach(() => {
    sends.length = 0
  })

  it("sends one request for a search: its tries are the door's", async () => {
    await expect(searcherOf([status(503), answer()]).search('news', window)).rejects.toThrow(SearchFailed)
    expect(sends).toEqual(['http://tavily.invalid/search'])
  })

  it.each([429, 503])('fails with SearchFailed when the answer that the door gives is %i', async (code) => {
    await expect(searcherOf([status(code)]).search('news', window)).rejects.toThrow(SearchFailed)
  })

  it('fails with a reason that says the time ran out', async () => {
    const timedOut = (): Promise<Response> =>
      Promise.reject(new DataRequestRefused(DATA_REQUEST_REFUSAL.Timeout, 'tavily.invalid'))
    await expect(searcherOf(timedOut).search('news', window)).rejects.toThrow(/did not answer in time/)
  })

  it('fails with a reason that says what a guard or the connection said', async () => {
    const lost = (): Promise<Response> => Promise.reject(new DataRequestFailed('tavily.invalid has no address'))
    await expect(searcherOf(lost).search('news', window)).rejects.toThrow(/could not be reached/)
  })

  it('fails with SearchFailed on a 400, with its status', async () => {
    await expect(searcherOf([status(400)]).search('news', window)).rejects.toThrow(/status 400/)
  })

  it('gives the door the time it may take and what a run has spent', async () => {
    const seen: unknown[] = []
    const tally = new OutsideTally('tavily')
    await new TavilySearcher({
      apiKey: 'k',
      apiUrl: 'http://tavily.invalid',
      requestTimeoutMs: 1234,
      tally,
      fetch: (_url, init) => {
        seen.push(init.outside)
        return Promise.resolve(answer())
      }
    }).search('news', window)
    expect(seen).toEqual([{ timeoutMs: 1234, tally }])
  })
})

describe('TavilySearcher (what a request finds of the key, task 12.13)', () => {
  it.each([
    [200, ['valid']],
    [401, ['invalid']],
    [432, ['quota_used_up']],
    [433, ['quota_used_up']],
    [400, []]
  ])('tells what a %i says of the key', async (code, expected) => {
    const found: string[] = []
    const searcher = new TavilySearcher({
      apiKey: 'k',
      apiUrl: 'http://tavily.invalid',
      keyFound: (state) => {
        found.push(state)
        return Promise.resolve()
      },
      fetch: () => Promise.resolve(code === 200 ? answer() : status(code))
    })

    await searcher.search('news', window).catch((error: unknown) => {
      expect(error).toBeInstanceOf(SearchFailed)
    })

    expect(found).toEqual(expected)
  })
})

describe('TavilySearcher (a test run, record 0013)', () => {
  const searcher = (fetch: (url: string, init: RequestInit) => Promise<Response>): TavilySearcher =>
    new TavilySearcher({ apiKey: 'held', apiUrl: 'https://tavily.example', fetch })

  it('sends its searches by the way it is given, and fails the source when the keys are exhausted', async () => {
    const asked: string[] = []
    await searcher((url) => {
      asked.push(url)
      return Promise.resolve(answer())
    }).search('q', window)

    expect(asked).toEqual(['https://tavily.example/search'])
    await expect(
      searcher(() => Promise.reject(new ServiceKeysExhausted('tavily'))).search('q', window)
    ).rejects.toThrow('the service has no key of tavily with room left')
  })
})
