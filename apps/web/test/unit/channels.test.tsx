import { destinationSchema } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { JSX } from 'react'
import { Channels } from '../../src/components/bots/channels/channels'
import { newDestinationOf } from '../../src/lib/bots/new-destination'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

// The card that connects a channel by Telegram asks the API by itself; its own tests are in connect-channel.test.tsx
// The card of the digest asks the API by itself; its own tests are in digest-card.test.tsx
jest.mock('../../src/components/bots/channels/digest-card', () => ({ DigestCard: () => null }))
jest.mock('../../src/components/bots/channels/connect-channel-card', () => ({ ConnectChannelCard: () => null }))

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const ADD = `POST /api/bots/${BOT_ID}/destinations`
const SAVE = `PUT /api/bots/${BOT_ID}`
const MAIN_TOKEN = `PUT /api/bots/${BOT_ID}/destinations/main/token`
const [main] = richBot.configuration.destinations
const one = { ...richBot, configuration: { ...richBot.configuration, destinations: main === undefined ? [] : [main] } }
const channels = (bot = one): JSX.Element => <Channels bot={bot} />

const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
/** The button that opens the form of a new channel in its window, in the language of the page. */
const openForm = (name = 'Add a channel'): void => {
  press(name)
}
const dialog = (): HTMLElement => screen.getByRole('dialog', { name: /Add a channel|Додати канал/ })

describe('the first template of a new channel', () => {
  it.each([
    ['uk', '📰 Головне за {date}'],
    ['en', '📰 Highlights of {date}']
  ] as const)('is one the contract takes, in the language of the bot (%s)', (language, header) => {
    const destination = newDestinationOf('@news_of_today', language)

    expect(destinationSchema.parse(destination)).toEqual(destination)
    expect(destination.template.header.text).toBe(header)
  })
})

describe("a bot's channels", () => {
  it('are added with their token and a first template, over the version that was read', async () => {
    const added = { ...one, version: 4 }
    const asked = stubApi({ [ADD]: () => json(added) })
    renderIn('en', channels())

    openForm()
    expect(within(dialog()).getByText(/@BotFather, send \/newbot/)).toBeInTheDocument()
    type('Channel address', ' @second_news ')
    type('Bot token', TOKEN)
    press('Check and add')

    expect(await screen.findByRole('status')).toHaveTextContent('@second_news is added.')
    expect(asked[0]).toMatchObject({
      body: { version: 3, token: TOKEN, destination: { channel: '@second_news', network: 'telegram' } }
    })
    // The window closes, the focus is back on the button, and the next window is empty
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add a channel' })).toHaveFocus()
    })
    expect(mockRouter.refresh).toHaveBeenCalled()
    openForm()
    expect(screen.getByLabelText('Bot token')).toHaveValue('')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('are added in a window that asks before it throws away what was typed', async () => {
    const asked = stubApi({})
    renderIn('en', channels())

    openForm()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    openForm()
    type('Channel address', '@second_news')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Throw away what you typed?')
    press('Keep editing')
    expect(screen.getByLabelText('Channel address')).toHaveValue('@second_news')
    press('Cancel')
    press('Throw it away')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add a channel' })).toHaveFocus()
    })
    expect(asked).toEqual([])
  })

  it('sends nothing for a wrong address, a wrong token, or a channel the bot has', () => {
    const asked = stubApi({})
    renderIn('en', channels())

    openForm()
    type('Channel address', 'nope')
    type('Bot token', 'nonsense')
    press('Check and add')

    expect(screen.getByLabelText('Channel address')).toHaveAccessibleDescription(
      'Write a @name or an id that starts with -100; a topic of a group after a slash.'
    )
    expect(screen.getByLabelText('Bot token')).toHaveAccessibleDescription(
      'This is not a Telegram bot token. Copy it whole from @BotFather.'
    )
    type('Channel address', '@NEWS_channel')
    press('Check and add')
    expect(screen.getByLabelText('Channel address')).toHaveAccessibleDescription('The bot has this channel already.')
    expect(asked).toEqual([])
  })

  it.each([
    ['en', 'channel_no_delete_right', 'Channel address', 'Bot token', 'Check and add', /may not delete messages/],
    ['uk', 'channel_not_admin', 'Адреса каналу', 'Токен бота', 'Перевірити й додати', /не адміністратор/],
    ['en', 'channel_not_forum', 'Channel address', 'Bot token', 'Check and add', /not a group with topics/],
    ['uk', 'channel_topic_unavailable', 'Адреса каналу', 'Токен бота', 'Перевірити й додати', /закрито чи видалено/]
  ] as const)('tell in %s what Telegram refuses (%s)', async (locale, code, channel, token, submit, text) => {
    stubApi({ [ADD]: () => refusal(code) })
    renderIn(locale, channels())

    openForm(locale === 'en' ? 'Add a channel' : 'Додати канал')
    type(channel, '@second_news')
    type(token, TOKEN)
    press(submit)

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    // The window stays open with what was typed
    expect(dialog()).toBeInTheDocument()
    expect(screen.getByLabelText(channel)).toHaveValue('@second_news')
    expect(screen.getByLabelText(token)).toHaveValue(TOKEN)
  })

  it('show the hint of a token, or that there is none, and save a new one', async () => {
    const status = { destinationId: 'main', hint: '…Dsaw', updatedAt: '2026-12-16T10:00:00.000Z' }
    const asked = stubApi({ [MAIN_TOKEN]: () => json(status) })
    renderIn('en', channels())

    expect(screen.getByText('No token yet: the bot cannot post here.')).toBeInTheDocument()
    type('New token for @news_channel', 'not a token')
    press('Save the token of @news_channel')
    expect(screen.getByLabelText('New token for @news_channel')).toHaveAttribute('aria-invalid', 'true')
    expect(asked).toEqual([])
    type('New token for @news_channel', TOKEN)
    press('Save the token of @news_channel')

    expect(await screen.findByText('Token set, ending …Dsaw')).toBeInTheDocument()
    expect(asked[0]).toMatchObject({ body: { token: TOKEN } })
    expect(screen.getByLabelText('New token for @news_channel')).toHaveValue('')
  })

  it('are removed only once confirmed, and the form says when there is none', async () => {
    const none = { ...one, version: 4, configuration: { ...one.configuration, destinations: [] } }
    const asked = stubApi({ [SAVE]: () => json(none) })
    renderIn('en', channels())

    press('Remove @news_channel')
    press('Keep it')
    expect(asked).toEqual([])
    press('Remove @news_channel')
    press('Yes, remove')

    await waitFor(() => {
      expect(screen.getByText('No channel yet.')).toBeInTheDocument()
    })
    expect(asked[0]).toMatchObject({ body: { version: 3, configuration: { destinations: [] } } })
  })
})
