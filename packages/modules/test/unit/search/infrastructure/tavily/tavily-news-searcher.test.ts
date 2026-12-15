import { jest } from '@jest/globals'
import { SearchFailed } from '../../../../../src/search/application/search-failed.js'
import { createTimeWindow } from '@quaerentor/kernel'
import { TavilyNewsSearcher } from '../../../../../src/search/infrastructure/tavily/tavily-news-searcher.js'

const window = createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T12:00:00Z'))
const answer = (): Response => Response.json({ results: [] })
const status = (code: number): Response => Response.json({ detail: 'failed' }, { status: code })

describe('TavilyNewsSearcher (statuses)', () => {
  const sleeps: number[] = []
  const searcher = new TavilyNewsSearcher({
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
