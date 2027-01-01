import type { BotProfile } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { LibraryProfile } from '../../src/components/bots/library/library-profile'
import { PublicBotView } from '../../src/components/bots-library/public-bot-view'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID } from './bot-fixture'
import { publicBot, PUBLIC_BOT_ID } from './public-bot-fixture'
import { renderIn } from './render'

// The channels that a bot's owner shows on its public page (I-243): the switches in the cabinet, and the button on the page.

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))
jest.mock('../../src/lib/avatar/avatar-image', () => ({ avatarImageOf: jest.fn(), coverImageOf: jest.fn() }))

const PROFILE = `/api/bots/${BOT_ID}/profile`
const INVITE = 'https://t.me/+PrivateInvite0001'
const NONE = { total: 0, recent: 0 }
const named = (change: Partial<BotProfile['channels'][number]> = {}): BotProfile['channels'][number] => ({
  destinationId: 'news',
  address: '@news_channel',
  named: true,
  on: false,
  name: '',
  link: null,
  presses: NONE,
  ...change
})
const club = (change: Partial<BotProfile['channels'][number]> = {}): BotProfile['channels'][number] => ({
  destinationId: 'club',
  address: '-1001234567890',
  named: false,
  on: false,
  name: '',
  link: null,
  presses: NONE,
  ...change
})
const profile = (channels: BotProfile['channels'], rest: Partial<BotProfile> = {}): BotProfile => ({
  botId: BOT_ID,
  published: true,
  publishedAt: '2026-12-20T10:00:00.000Z',
  anonymous: false,
  description: '',
  image: null,
  coverImage: null,
  coverColor: null,
  review: 'none',
  reviewReason: null,
  reviewRequired: false,
  blockedReason: null,
  blocked: false,
  mayPublish: true,
  mayPublishReason: null,
  public: true,
  blockedBy: null,
  authorName: 'Ann Smith',
  imagesAvailable: true,
  hideRuns: false,
  autoUpdate: true,
  channels,
  snapshot: {
    publicAt: '2026-12-20T10:00:00.000Z',
    waitingAt: null,
    differences: [],
    rejectedReason: null,
    hiddenRuns: 0,
    automatic: false,
    locked: false
  },
  ...rest
})

describe('the switches of the channels, in the cabinet (I-243)', () => {
  const channels = (): HTMLElement => screen.getByTestId('public-channels')

  it('offers a switch for each live channel, off at first, and says that everyone will see the name and can join', () => {
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile([named(), club()])} />)

    expect(within(channels()).getAllByRole('checkbox', { name: 'Show this channel on the public page' })).toHaveLength(
      2
    )
    for (const box of within(channels()).getAllByRole('checkbox')) expect(box).not.toBeChecked()
    expect(within(channels()).queryByLabelText('Invitation link of the channel')).toBeNull()
    fireEvent.click(within(screen.getByTestId('public-channel-news')).getByRole('checkbox'))
    expect(screen.getByText('Everyone will see this channel’s name and can join it.')).toBeVisible()
  })

  it('says that no channel is offered when the bot has no live Telegram channel', () => {
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile([])} />)

    expect(screen.getByTestId('no-channels')).toHaveTextContent(/has no live Telegram channel/)
    expect(within(channels()).queryByRole('button', { name: 'Save the channels' })).toBeNull()
  })

  it('sends the whole set that is on: a channel with a public name by its name, and no link', async () => {
    const asked = stubApi({
      [`PUT ${PROFILE}`]: () => json(profile([named({ on: true, name: '@news_channel' }), club()]))
    })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile([named(), club()])} />)

    expect(screen.getByRole('button', { name: 'Save the channels' })).toBeDisabled()
    fireEvent.click(within(screen.getByTestId('public-channel-news')).getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Save the channels' }))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { channels: [{ destinationId: 'news' }] } }])
    })
    expect(await screen.findByLabelText('Name on the page')).toHaveValue('@news_channel')
  })

  it('asks a private channel for its name and an invitation link of Telegram, and sends nothing until both are right', async () => {
    const asked = stubApi({
      [`PUT ${PROFILE}`]: () => json(profile([named(), club({ on: true, name: 'The club', link: INVITE })]))
    })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile([named(), club()])} />)

    fireEvent.click(within(screen.getByTestId('public-channel-club')).getByRole('checkbox'))
    fireEvent.change(screen.getByLabelText('Invitation link of the channel'), {
      target: { value: 'https://evil.example/+PrivateInvite0001' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save the channels' }))

    expect(await screen.findByText(/This is not an invitation link of Telegram/)).toBeVisible()
    expect(asked).toEqual([])
    fireEvent.change(screen.getByLabelText('Invitation link of the channel'), { target: { value: INVITE } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the channels' }))
    expect(await screen.findByText('Type the name that the page shows.')).toBeVisible()
    fireEvent.change(screen.getByLabelText('Name on the page'), { target: { value: 'The club' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the channels' }))

    await waitFor(() => {
      expect(asked).toEqual([
        {
          method: 'PUT',
          path: PROFILE,
          body: { channels: [{ destinationId: 'club', name: 'The club', link: INVITE }] }
        }
      ])
    })
    expect(screen.getByText('Anyone who sees the page may then join this private channel.')).toBeVisible()
  })

  it('switches a channel off by sending the set without it', async () => {
    const asked = stubApi({ [`PUT ${PROFILE}`]: () => json(profile([named(), club()])) })
    renderIn(
      'en',
      <LibraryProfile botId={BOT_ID} initial={profile([named({ on: true, name: '@news_channel' }), club()])} />
    )

    fireEvent.click(within(screen.getByTestId('public-channel-news')).getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Save the channels' }))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { channels: [] } }])
    })
  })

  it('tells the presses of the button in all and for the last days, and that they are presses and not people', () => {
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile([named({ on: true, name: '@news_channel', presses: { total: 12, recent: 5 } })])}
      />
    )

    expect(screen.getByTestId('public-channel-presses-news')).toHaveTextContent(
      'Presses of the button: 12 in all, 5 in the last 30 days.'
    )
    expect(screen.getByText(/count presses of the button, not people who joined/)).toBeVisible()
  })

  it('warns, for a bot published without its author’s name, that the channel may tell who the author is', () => {
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile([named()], { anonymous: true })} />)

    expect(screen.getByTestId('channels-anonymous')).toHaveTextContent(/the channel may still tell who the author is/)
  })

  it('shows the refusal of the service in words', async () => {
    stubApi({
      [`PUT ${PROFILE}`]: () => refusal('public_channel_refused')
    })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile([named()])} />)

    fireEvent.click(within(screen.getByTestId('public-channel-news')).getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Save the channels' }))

    expect(await screen.findByText(/A channel could not be shown/)).toBeVisible()
  })
})

describe('the button on the public page (I-243)', () => {
  const channel = {
    id: 'news',
    name: '@news_channel',
    join: `/api/bots-library/bots/${PUBLIC_BOT_ID}/channels/news/join`
  }

  it('shows each chosen channel by its name with a button that leads to the service’s address, never to the link', () => {
    renderIn(
      'en',
      <PublicBotView
        bot={publicBot({
          channels: [channel, { id: 'club', name: 'The club', join: channel.join.replace('news', 'club') }]
        })}
        runs={[]}
      />
    )

    const box = within(screen.getByTestId('public-bot-channels'))
    expect(box.getAllByRole('listitem')).toHaveLength(2)
    const button = box.getByRole('link', { name: 'Join @news_channel in Telegram' })
    expect(button).toHaveTextContent('Join in Telegram')
    expect(button).toHaveAttribute('href', channel.join)
    expect(button).toHaveAttribute('rel', expect.stringContaining('nofollow'))
    expect(box.getByText('The club')).toBeVisible()
    expect(box.getByText(/counts presses of this button/)).toBeVisible()
    expect(document.body.innerHTML).not.toContain('t.me/')
  })

  it('draws nothing for a bot that shows no channel', () => {
    renderIn('en', <PublicBotView bot={publicBot()} runs={[]} />)

    expect(screen.queryByTestId('public-bot-channels')).toBeNull()
  })

  it('says it in every language', () => {
    for (const [locale, join] of [
      ['uk', 'Долучитися в Telegram'],
      ['ru', 'Присоединиться в Telegram'],
      ['de', 'In Telegram beitreten'],
      ['fr', 'Rejoindre sur Telegram'],
      ['pl', 'Dołącz w Telegramie']
    ] as const) {
      const { unmount } = renderIn(locale, <PublicBotView bot={publicBot({ channels: [channel] })} runs={[]} />)
      expect(within(screen.getByTestId('public-bot-channels')).getByText(join)).toBeVisible()
      unmount()
    }
  })
})
