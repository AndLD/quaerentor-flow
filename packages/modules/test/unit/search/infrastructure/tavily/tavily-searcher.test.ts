import { ServiceKeysExhausted } from '@quaerentor/kernel'
import { jest } from '@jest/globals'
import { SearchFailed } from '../../../../../src/search/application/search-failed.js'
import { createTimeWindow } from '@quaerentor/kernel'
import { TavilySearcher } from '../../../../../src/search/infrastructure/tavily/tavily-searcher.js'

const window = createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T12:00:00Z'))
const answer = (): Response => Response.json({ results: [] })
const status = (code: number): Response => Response.json({ detail: 'failed' }, { status: code })

describe('TavilySearcher (statuses)', () => {
  const sleeps: number[] = []
  const searcher = new TavilySearcher({
    apiKey: 'k',
    apiUrl: 'http://tavily.invalid',
    sleep: (ms) => {
      sleeps.push(ms)
      return Promise.resolve()
    }
  })
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    sleeps.length = 0
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it('tries again after a 503 and returns the next answer', async () => {
    fetchMock.mockResolvedValueOnce(status(503)).mockResolvedValueOnce(answer())

    await expect(searcher.search('news', window)).resolves.toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sleeps).toEqual([2000])
  })

  it('fails with SearchFailed when every try answers 503', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(status(503)))

    await expect(searcher.search('news', window)).rejects.toThrow(SearchFailed)
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('does not try again after a 400', async () => {
    fetchMock.mockResolvedValueOnce(status(400))

    await expect(searcher.search('news', window)).rejects.toThrow(/status 400/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('TavilySearcher (what a request finds of the key, task 12.13)', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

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
      }
    })
    fetchMock.mockResolvedValueOnce(code === 200 ? answer() : status(code))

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
