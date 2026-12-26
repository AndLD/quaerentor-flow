import type { Bot } from '@quaerentor/contracts'
import { readGuideFacts } from '../../src/lib/guide/read-facts'
import { richBot } from './bot-fixture'

const onServiceKeys = { value: false }
const mockKeys = jest.fn<Promise<{ provider: string }[]>, []>()
const mockBotKeys = jest.fn<Promise<{ provider: string }[]>, []>()
const mockRuns = jest.fn<Promise<{ state: string; delivered?: true }[] | null>, []>()
const mockTelegram = jest.fn<Promise<{ bots: unknown[] }>, []>()

jest.mock('../../src/lib/keys/read-keys', () => ({
  readKeys: () => mockKeys(),
  readKeyList: async () => ({ keys: await mockKeys(), serviceKeys: onServiceKeys.value }),
  readBotKeys: () => mockBotKeys()
}))
jest.mock('../../src/lib/bots/read-runs', () => ({ readRuns: () => mockRuns() }))
jest.mock('../../src/lib/telegram/read-telegram-bots', () => ({ readTelegramBots: () => mockTelegram() }))

const [main] = richBot.configuration.destinations
if (main === undefined) throw new Error('the fixture has a destination')
const botWith = (destinations: Bot['configuration']['destinations'], more: Partial<Bot> = {}): Bot => ({
  ...richBot,
  configuration: { ...richBot.configuration, destinations },
  tokens: [],
  ...more
})
const digest = { ...main, id: 'digest', network: 'telegram-digest' as const, channel: 'private-chat' }

beforeEach(() => {
  onServiceKeys.value = false
  mockKeys.mockResolvedValue([])
  mockBotKeys.mockResolvedValue([])
  mockRuns.mockResolvedValue([])
  mockTelegram.mockResolvedValue({ bots: [] })
})

describe('what the service has checked for the guide to real work', () => {
  it('has nothing for a bot with no key, no Telegram bot, no destination and no run', async () => {
    expect(await readGuideFacts(botWith([]))).toEqual({
      geminiKey: false,
      telegramBot: false,
      channel: false,
      digest: false,
      postSent: false,
      switchedOn: false
    })
  })

  it('takes a key of Gemini, a Telegram bot of the user, a published run and a scheduled run to come', async () => {
    mockKeys.mockResolvedValue([{ provider: 'gemini' }])
    mockTelegram.mockResolvedValue({ bots: [{}] })
    mockRuns.mockResolvedValue([{ state: 'previewed' }, { state: 'published', delivered: true }])

    expect(await readGuideFacts(botWith([], { nextRunAt: '2026-12-13T09:00:00.000Z' }))).toEqual({
      geminiKey: true,
      telegramBot: true,
      channel: false,
      digest: false,
      postSent: true,
      switchedOn: true
    })
  })

  it('counts the key of the model as held for a user on the service’s keys, who is asked for none (13.21)', async () => {
    onServiceKeys.value = true

    expect(await readGuideFacts(botWith([main]))).toMatchObject({ geminiKey: true })
  })

  it('takes a key of Gemini that the bot has of its own, as the account’s', async () => {
    mockBotKeys.mockResolvedValue([{ provider: 'gemini' }])

    expect(await readGuideFacts(botWith([]))).toMatchObject({ geminiKey: true })
    mockBotKeys.mockResolvedValue([{ provider: 'tavily' }])
    expect(await readGuideFacts(botWith([]))).toMatchObject({ geminiKey: false })
  })

  it('counts a post as sent only for a published run that a delivery reached a channel for, not for runs a copy imported', async () => {
    mockRuns.mockResolvedValue([{ state: 'published' }, { state: 'published' }, { state: 'previewed' }])
    expect(await readGuideFacts(botWith([]))).toMatchObject({ postSent: false })

    mockRuns.mockResolvedValue([{ state: 'published' }, { state: 'published', delivered: true }])
    expect(await readGuideFacts(botWith([]))).toMatchObject({ postSent: true })
  })

  it('takes a channel only with its token, and a digest or a channel only while it is not off', async () => {
    const withToken = { tokens: [{ destinationId: 'main', hint: '…x', updatedAt: '2026-12-12T10:00:00.000Z' }] }

    expect(await readGuideFacts(botWith([main], withToken))).toMatchObject({ channel: true, telegramBot: true })
    expect(await readGuideFacts(botWith([main]))).toMatchObject({ channel: false })
    expect(await readGuideFacts(botWith([{ ...main, mode: 'off' }], withToken))).toMatchObject({ channel: false })
    expect(await readGuideFacts(botWith([digest]))).toMatchObject({ digest: true })
    expect(await readGuideFacts(botWith([{ ...digest, mode: 'off' }]))).toMatchObject({ digest: false })
  })

  it('goes on without the Telegram bots when they cannot be read, and without runs for a bot that has none', async () => {
    mockTelegram.mockRejectedValue(new Error('the service has no Telegram bot'))
    mockRuns.mockResolvedValue(null)

    expect(await readGuideFacts(botWith([]))).toMatchObject({ telegramBot: false, postSent: false })
  })
})
