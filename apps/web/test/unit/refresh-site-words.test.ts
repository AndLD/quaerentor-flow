/**
 * @jest-environment node
 */
import { refreshSiteWords } from '../../src/lib/site/refresh-site-words'
import { SITE_WORDS_TAG } from '../../src/lib/site/site-words'

const mockUpdateTag = jest.fn()
const mockGet = jest.fn<Promise<{ response: { ok: boolean } }>, [string]>()

jest.mock('next/cache', () => ({ updateTag: (tag: string): void => void mockUpdateTag(tag) }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))

beforeEach(() => {
  jest.clearAllMocks()
})

describe('ending the server’s copy of the landing page’s words (task 14.10)', () => {
  it('ends it for an admin the API lets read what they edit', async () => {
    mockGet.mockResolvedValue({ response: { ok: true } })

    expect(await refreshSiteWords()).toBe(true)
    expect(mockGet).toHaveBeenCalledWith('/admin/site-content')
    expect(mockUpdateTag).toHaveBeenCalledWith(SITE_WORDS_TAG)
  })

  it('ends nothing for anyone the API refuses', async () => {
    mockGet.mockResolvedValue({ response: { ok: false } })

    expect(await refreshSiteWords()).toBe(false)
    expect(mockUpdateTag).not.toHaveBeenCalled()
  })
})
