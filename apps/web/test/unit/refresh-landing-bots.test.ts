/**
 * @jest-environment node
 */
import { LANDING_BOTS_TAG } from '../../src/lib/bots-library/read-landing-bots'
import { refreshLandingBots } from '../../src/lib/bots-library/refresh-landing-bots'

const mockUpdateTag = jest.fn()
const mockPost = jest.fn<Promise<{ response: { ok: boolean } }>, [string, unknown]>()

jest.mock('next/cache', () => ({ updateTag: (tag: string): void => void mockUpdateTag(tag) }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ POST: (path: string, init: unknown) => mockPost(path, init) })
}))

beforeEach(() => {
  jest.clearAllMocks()
})

describe('ending the server’s copy of the bots of the landing page (task 25.8)', () => {
  it('ends it for an admin the API lets read the marked bots', async () => {
    mockPost.mockResolvedValue({ response: { ok: true } })

    expect(await refreshLandingBots()).toBe(true)
    expect(mockPost).toHaveBeenCalledWith('/admin/bots-library/search', { body: { show: 'landing' } })
    expect(mockUpdateTag).toHaveBeenCalledWith(LANDING_BOTS_TAG)
  })

  it('ends nothing for anyone the API refuses', async () => {
    mockPost.mockResolvedValue({ response: { ok: false } })

    expect(await refreshLandingBots()).toBe(false)
    expect(mockUpdateTag).not.toHaveBeenCalled()
  })
})
