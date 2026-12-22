import { type BotConfiguration, DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { Channels } from '../../src/components/bots/channels/channels'
import { channelsOf, isDigest, withDigest, withoutDigest } from '../../src/lib/bots/digest'
import { json, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

jest.mock('../../src/components/bots/channels/connect-channel-card', () => ({ ConnectChannelCard: () => null }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/bots',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() })
}))

const CHAT = 'GET /api/account/telegram'
const BOTS = 'GET /api/account/telegram-bots'
const SAVE = `PUT /api/bots/${BOT_ID}`
const later = '2026-12-21T10:10:00.000Z'
const URL_OF = 'https://t.me/flow_test_bot?start=abc'
const joined = { available: true, chat: { name: '@ann', joinedAt: later } }
const card = (): HTMLElement => screen.getByRole('region', { name: 'Digest to your private chat' })
const tick = (): Promise<void> =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(3000)
  })

describe('the digest of a bot', () => {
  const { configuration } = richBot

  it('is a destination that is made once, with the template of a new channel, and taken off alone', () => {
    const on = withDigest(configuration, 'en')
    const digest = on.destinations.find(isDigest)

    expect(on.destinations).toHaveLength(configuration.destinations.length + 1)
    expect(digest).toMatchObject({ network: NETWORK.Digest, channel: DIGEST_CHANNEL })
    expect(withDigest(on, 'en')).toBe(on)
    expect(withoutDigest(on).destinations).toEqual(configuration.destinations)
    expect(channelsOf(on.destinations)).toEqual(configuration.destinations)
  })
})

describe('the card of the digest', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('shows nothing where the service has no Telegram bot', async () => {
    stubApi({ [CHAT]: () => json({ available: false }) })
    renderIn('en', <Channels bot={richBot} />)
    await tick()

    expect(screen.queryByRole('region', { name: 'Digest to your private chat' })).not.toBeInTheDocument()
  })

  it('asks to join the chat first, then waits for Start with the link', async () => {
    let state: object = { available: true }
    stubApi({
      [CHAT]: () => json(state),
      'POST /api/account/telegram/link': () => {
        state = { available: true, link: { state: 'waiting', expiresAt: later } }
        return json({ url: URL_OF, expiresAt: later }, 201)
      }
    })
    renderIn('en', <Channels bot={richBot} />)
    await tick()
    expect(card()).toHaveTextContent('Join the chat first')
    expect(within(card()).queryByRole('button', { name: /Switch the digest/ })).not.toBeInTheDocument()

    fireEvent.click(within(card()).getByRole('button', { name: 'Join the chat in Telegram' }))
    await tick()

    expect(within(card()).getByRole('link', { name: 'Open Telegram' })).toHaveAttribute('href', URL_OF)
  })

  it('switches the digest on and off over the version that was read, and says what it is', async () => {
    const withIt = { ...richBot, version: 4, configuration: withDigest(richBot.configuration, 'en') }
    let saves = 0
    const asked = stubApi({
      [CHAT]: () => json(joined),
      [SAVE]: () => json(saves++ === 0 ? withIt : richBot)
    })
    renderIn('en', <Channels bot={richBot} />)
    await tick()
    expect(card()).toHaveTextContent('Joined as @ann. The digest is off.')
    expect(card()).toHaveTextContent('48 hours')

    fireEvent.click(within(card()).getByRole('button', { name: 'Switch the digest on' }))
    await tick()

    const [saved] = asked.filter(({ method }) => method === 'PUT')
    const sent = saved?.body as { version: number; configuration: BotConfiguration }
    expect(sent.version).toBe(richBot.version)
    expect(sent.configuration.destinations.some(isDigest)).toBe(true)
    expect(card()).toHaveTextContent('The digest is on')

    fireEvent.click(within(card()).getByRole('button', { name: 'Switch the digest off' }))
    await tick()
    expect(asked.filter(({ method }) => method === 'PUT')[1]?.body).toMatchObject({ version: 4 })
    expect(screen.queryByText(DIGEST_CHANNEL)).not.toBeInTheDocument()
  })

  it('says that the digests wait while Telegram does not take the service’s bot', async () => {
    stubApi({ [CHAT]: () => json(joined), [BOTS]: () => json({ joined: true, bots: [], managerDown: true }) })
    renderIn('en', <Channels bot={richBot} />)
    await tick()

    expect(card()).toHaveTextContent('the digests wait')
    expect(card()).toHaveTextContent('@BotFather')
  })
})
