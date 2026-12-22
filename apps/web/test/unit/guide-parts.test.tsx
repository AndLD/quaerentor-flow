import type { Bot } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { DigestStep } from '../../src/components/guide/digest-step'
import { SendTestPost } from '../../src/components/guide/send-test-post'
import { StepsLeftCard } from '../../src/components/guide/steps-left'
import { SwitchOn } from '../../src/components/guide/switch-on'
import { readTelegramBots } from '../../src/lib/telegram/read-telegram-bots'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/welcome', useRouter: () => mockRouter }))
// The card of the digest asks the API by itself; its own tests are in digest-card.test.tsx
jest.mock('../../src/components/bots/channels/digest-card', () => ({
  DigestCard: ({ bot, onChanged }: { bot: Bot; onChanged: (bot: Bot) => void }) => (
    <button
      onClick={() => {
        onChanged({ ...bot, version: bot.version + 1 })
      }}
    >
      Switched
    </button>
  )
}))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const without: Bot = { ...richBot, configuration: { ...richBot.configuration, destinations: [] } }

describe('the parts of the guide to real work', () => {
  it('keeps the guide in step when the digest is switched', () => {
    renderIn('en', <DigestStep bot={richBot} />)

    press('Switched')

    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('has no post to send where the bot has no channel, and tells a refusal of the one it sends', async () => {
    const { unmount } = renderIn('en', <SendTestPost bot={without} />)
    expect(screen.getByText('Add a channel first.')).toBeInTheDocument()
    unmount()

    stubApi({ [`POST /api/bots/${BOT_ID}/destinations/main/test-post`]: () => refusal('channel_off', 409) })
    renderIn('en', <SendTestPost bot={richBot} />)
    press('Post a test here')

    expect(await screen.findByRole('alert')).toHaveTextContent('This channel is off')
  })

  it('shows no card of steps left when every step is done', () => {
    const done = { geminiKey: true, telegramBot: true, channel: true, digest: true, postSent: true, switchedOn: true }
    const { container } = renderIn('en', <StepsLeftCard botId={BOT_ID} goal="channel" facts={done} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('says what keeps a bot from its first run: when it is on, paused, or has no live channel', async () => {
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/resume`]: () => json({}) })
    const on = { ...richBot, nextRunAt: '2026-12-13T09:00:00.000Z' }
    const { unmount } = renderIn('en', <SwitchOn bot={on} timeZone="UTC" />)
    expect(screen.getByRole('status')).toHaveTextContent('Its first scheduled run: Dec 13, 2026, 9:00 AM GMT+0.')
    unmount()

    const paused = { ...richBot, state: 'paused' as const }
    const second = renderIn('en', <SwitchOn bot={paused} timeZone="UTC" />)
    press('Switch the bot on')
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    second.unmount()

    const [main] = richBot.configuration.destinations
    const off = {
      ...richBot,
      configuration: { ...richBot.configuration, destinations: [{ ...main, mode: 'off' as const }] }
    }
    const third = renderIn('en', <SwitchOn bot={off as Bot} timeZone="UTC" />)
    expect(screen.getByRole('link', { name: 'Change that on the channels page' })).toBeInTheDocument()
    third.unmount()

    // An active bot with a live channel and no run to come says nothing more
    const quiet = renderIn('en', <SwitchOn bot={richBot} timeZone="UTC" />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    quiet.unmount()
  })

  it('reads the Telegram bots of the visitor on the server', async () => {
    mockGet.mockResolvedValue({ data: { bots: [], joined: true }, response: { status: 200 } })

    expect(await readTelegramBots()).toEqual({ bots: [], joined: true })
    expect(mockGet).toHaveBeenCalledWith('/account/telegram-bots')
  })
})
