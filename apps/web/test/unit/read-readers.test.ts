import { BOT_STANDING } from '@quaerentor/contracts'
import { readBotReaders } from '../../src/lib/bots/read-readers'

const mockGet = jest.fn()
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (...args: unknown[]) => mockGet(...args) as unknown })
}))

const CARD = { language: 'en', readers: [], more: false, links: [] }
const BOT = '00000000-0000-4000-8000-0000000000b1'

describe("the reading of a bot's readers on the server", () => {
  beforeEach(() => mockGet.mockReset())

  it.each([BOT_STANDING.Viewer, BOT_STANDING.Editor, BOT_STANDING.Manager])(
    'is never asked for a guest, who is %s',
    async (access) => {
      expect(await readBotReaders(BOT, { access })).toBeNull()
      expect(mockGet).not.toHaveBeenCalled()
    }
  )

  it('is none for an owner whom the API answers as for no bot, and the card for one whom it answers', async () => {
    mockGet.mockResolvedValueOnce({ response: { status: 404 }, data: undefined })
    expect(await readBotReaders(BOT, { access: BOT_STANDING.Owner })).toBeNull()
    mockGet.mockResolvedValueOnce({ response: { status: 200 }, data: CARD })
    expect(await readBotReaders(BOT, { access: BOT_STANDING.Owner })).toEqual(CARD)
  })

  it('does not hide an answer that failed: the error page shows it', async () => {
    mockGet.mockResolvedValueOnce({ response: { status: 500 }, data: undefined, error: {} })
    await expect(readBotReaders(BOT, { access: BOT_STANDING.Owner })).rejects.toThrow()
  })
})
