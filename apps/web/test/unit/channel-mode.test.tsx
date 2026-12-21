import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { JSX } from 'react'
import { Channels } from '../../src/components/bots/channels/channels'
import { hasNoLiveDestination, leavesNoneLive, withMode } from '../../src/lib/bots/channel-mode'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

// The cards that connect a channel and the digest ask the API by themselves; their own tests are in their files
jest.mock('../../src/components/bots/channels/digest-card', () => ({ DigestCard: () => null }))
jest.mock('../../src/components/bots/channels/connect-channel-card', () => ({ ConnectChannelCard: () => null }))

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const SAVE = `PUT /api/bots/${BOT_ID}`
const TEST_POST = `POST /api/bots/${BOT_ID}/destinations/second/test-post`
const [main] = richBot.configuration.destinations
if (main === undefined) throw new Error('the fixture has a destination')
const second = { ...main, id: 'second', channel: '@second_news', mode: 'test' as const }
const two = { ...richBot, configuration: { ...richBot.configuration, destinations: [main, second] } }
const one = { ...richBot, configuration: { ...richBot.configuration, destinations: [main] } }
const channels = (bot = two): JSX.Element => <Channels bot={bot} />

const press = (name: string, group?: HTMLElement): void => {
  const scope = group === undefined ? screen : within(group)
  fireEvent.click(scope.getByRole('radio', { name }))
}
const modesOf = (channel: string): HTMLElement => screen.getByRole('radiogroup', { name: `What ${channel} gets` })

describe('the modes of the channels of a bot', () => {
  it('show the mode of each channel at a glance, with what it means', () => {
    stubApi({})
    renderIn('en', channels())

    expect(within(modesOf('@news_channel')).getByRole('radio', { name: 'Live' })).toBeChecked()
    expect(within(modesOf('@second_news')).getByRole('radio', { name: 'Test' })).toBeChecked()
    expect(screen.getByText(/Each live channel costs requests of your Gemini key/)).toBeInTheDocument()
    expect(screen.getByText(/gets a post only when you press “Post a test here”/)).toBeInTheDocument()
  })

  it('switch a channel at once as a new version of the bot, and bring it back with one press', async () => {
    const asked = stubApi({ [SAVE]: () => json(two) })
    renderIn('en', channels())

    press('Off', modesOf('@second_news'))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: {
        version: 3,
        configuration: {
          destinations: [
            { id: 'main', mode: 'live' },
            { id: 'second', mode: 'off' }
          ]
        }
      }
    })
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('ask before the last live channel is switched, and keep it live when the answer is no', async () => {
    const asked = stubApi({ [SAVE]: () => json(one) })
    renderIn('en', channels(one))

    press('Test')
    expect(screen.getByText(/last live channel/)).toBeInTheDocument()
    expect(asked).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Keep it live' }))
    expect(screen.queryByText(/last live channel/)).not.toBeInTheDocument()
    press('Test')
    fireEvent.click(screen.getByRole('button', { name: 'Yes, switch it' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ body: { configuration: { destinations: [{ id: 'main', mode: 'test' }] } } })
  })

  it('send a post to a test channel by its own button, and link to the run', async () => {
    const asked = stubApi({ [TEST_POST]: () => json({ id: 'run-1' }) })
    renderIn('en', channels())

    expect(screen.getAllByRole('button', { name: 'Post a test here' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Post a test here' }))

    expect(await screen.findByText('A test post is on its way to @second_news.')).toBeInTheDocument()
    expect(asked).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'See the run' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/runs/run-1`
    )
  })

  it.each([
    ['en', 'channel_off', /This channel is off/],
    ['uk', 'no_live_channel', /Жоден канал цього бота не робочий/]
  ] as const)('tell in %s why a test post is refused (%s)', async (locale, code, text) => {
    stubApi({ [TEST_POST]: () => refusal(code, 409) })
    renderIn(locale, channels())

    fireEvent.click(
      screen.getByRole('button', { name: locale === 'en' ? 'Post a test here' : 'Надіслати сюди тестовий допис' })
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })
})

describe('the modes of the destinations as the pages read them', () => {
  const { configuration } = two

  it('change one destination alone', () => {
    expect(withMode(configuration, 'second', 'live').destinations.map(({ mode }) => mode)).toEqual(['live', 'live'])
  })

  it('know when a switch leaves no live destination, and when a bot has one', () => {
    // The test channel is no live one: the first is the last
    expect(leavesNoneLive(configuration, main, 'test')).toBe(true)
    expect(leavesNoneLive(withMode(configuration, 'second', 'live'), main, 'test')).toBe(false)
    expect(leavesNoneLive(one.configuration, main, 'off')).toBe(true)
    expect(leavesNoneLive(one.configuration, main, 'live')).toBe(false)
    expect(leavesNoneLive(configuration, second, 'off')).toBe(false)
    expect(hasNoLiveDestination(configuration)).toBe(false)
    expect(hasNoLiveDestination(withMode(one.configuration, 'main', 'off'))).toBe(true)
    // A bot with no destination has not been given one yet
    expect(hasNoLiveDestination({ destinations: [] })).toBe(false)
  })
})
