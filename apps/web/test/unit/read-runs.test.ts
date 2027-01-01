/**
 * @jest-environment node
 */
import { readRun, readRuns } from '../../src/lib/bots/read-runs'

const mockGet = jest.fn()

jest.mock('../../src/lib/api/server-client', () => ({ createServerApi: () => Promise.resolve({ GET: mockGet }) }))

const answer = (status: number, data?: unknown): unknown => ({
  response: new Response(null, { status }),
  data,
  ...(data === undefined && { error: { code: 'internal', message: 'x' } })
})

describe('the runs of a bot, asked on the server', () => {
  it('are the newest runs and one run with its report', async () => {
    mockGet.mockResolvedValueOnce(answer(200, { runs: [] })).mockResolvedValueOnce(answer(200, { topics: [] }))

    expect(await readRuns('b')).toEqual([])
    expect(await readRun('b', 'r')).toEqual({
      topics: [],
      kept: [],
      posts: [],
      // A list that the answer does not hold is read as empty (I-248)
      problems: { failedSources: [], searchesLeftOut: [], leftOutItems: [], footerFallbacks: [], channelsLeftOut: [] }
    })
  })

  it('are nothing for a bot or a run that is not the visitor’s, and an error for an API that does not answer', async () => {
    mockGet.mockResolvedValue(answer(404))
    expect(await readRuns('b')).toBeNull()
    expect(await readRun('b', 'r')).toBeNull()

    mockGet.mockResolvedValue(answer(500))
    await expect(readRuns('b')).rejects.toThrow('the runs of a bot')
    await expect(readRun('b', 'r')).rejects.toThrow('a run')
  })
})
