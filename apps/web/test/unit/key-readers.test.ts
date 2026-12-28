import { hasKeyOf } from '../../src/lib/bots/read-bots'
import { hasOwnGeminiKey } from '../../src/lib/bots/read-test'

const onServiceKeys = { value: false }
const mockKeys = jest.fn<Promise<{ provider: string }[]>, []>()
const mockBotKeys = jest.fn<Promise<{ provider: string }[]>, [string]>()

jest.mock('../../src/lib/keys/read-keys', () => ({
  readKeys: () => mockKeys(),
  readKeyList: async () => ({ keys: await mockKeys(), serviceKeys: onServiceKeys.value }),
  readBotKeys: (botId: string) => mockBotKeys(botId),
  readBotKeyList: async (botId: string) => ({
    keys: await mockBotKeys(botId),
    serviceKeys: onServiceKeys.value,
    accountProviders: (await mockKeys()).map(({ provider }) => provider)
  })
}))
jest.mock('../../src/lib/api/server-client', () => ({ createServerApi: jest.fn() }))

describe('the reading of which keys a bot has (I-188)', () => {
  it('counts every key of every provider as held for a user on the service’s keys, and asks for none (13.21)', async () => {
    onServiceKeys.value = true

    expect(await hasKeyOf('tavily')).toBe(true)
    expect(await hasKeyOf('gemini', 'bot')).toBe(true)
    expect(await hasOwnGeminiKey()).toBe(true)
  })

  beforeEach(() => {
    onServiceKeys.value = false
    mockKeys.mockResolvedValue([])
    mockBotKeys.mockResolvedValue([])
  })

  it('counts the account’s key for every bot, and a bot’s own key for that bot alone', async () => {
    mockKeys.mockResolvedValue([{ provider: 'tavily' }])
    expect(await hasKeyOf('tavily')).toBe(true)
    expect(await hasKeyOf('tavily', 'bot')).toBe(true)

    mockKeys.mockResolvedValue([])
    mockBotKeys.mockResolvedValue([{ provider: 'tavily' }])
    expect(await hasKeyOf('tavily')).toBe(false)
    expect(await hasKeyOf('tavily', 'bot')).toBe(true)
    expect(await hasKeyOf('gemini', 'bot')).toBe(false)
    expect(mockBotKeys).toHaveBeenCalledWith('bot')
  })

  it('says a bot has a key of Gemini when its own is set, though the account has none', async () => {
    mockBotKeys.mockResolvedValue([{ provider: 'gemini' }])

    expect(await hasOwnGeminiKey()).toBe(false)
    expect(await hasOwnGeminiKey('bot')).toBe(true)
  })
})
