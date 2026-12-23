/**
 * @jest-environment node
 */
import { readBotStatistics } from '../../src/lib/bots/read-statistics'

const mockGet = jest.fn()

jest.mock('../../src/lib/api/server-client', () => ({ createServerApi: () => Promise.resolve({ GET: mockGet }) }))

const answer = (status: number, data?: unknown): unknown => ({
  response: new Response(null, { status }),
  data,
  ...(data === undefined && { error: { code: 'internal', message: 'x' } })
})

describe('the statistics of a bot, asked on the server', () => {
  it('are what the API counts for the bot of the visitor', async () => {
    mockGet.mockResolvedValue(answer(200, { periods: {}, channels: [] }))

    expect(await readBotStatistics('b')).toEqual({ periods: {}, channels: [] })
    expect(mockGet).toHaveBeenCalledWith('/bots/{botId}/statistics', { params: { path: { botId: 'b' } } })
  })

  it('are nothing for a bot that is not the visitor’s, and an error for an API that does not answer', async () => {
    mockGet.mockResolvedValue(answer(404))
    expect(await readBotStatistics('b')).toBeNull()

    mockGet.mockResolvedValue(answer(500))
    await expect(readBotStatistics('b')).rejects.toThrow('the statistics of a bot')
  })
})
