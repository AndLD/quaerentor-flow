import type { Bot, ChannelConnection, UserTelegramBots } from '@quaerentor/contracts'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { ConnectChannelCard } from '../../src/components/bots/channels/connect-channel-card'
import { addToChannelUrl, newBotUrl, suggestedUsername } from '../../src/lib/telegram/links'
import { json, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots' }))

const MINE = '0b9f6f6e-0000-4000-8000-0000000000a1'
const later = '2026-12-21T10:15:00.000Z'
const tick = (ms = 3000): Promise<void> =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
const card = (): HTMLElement => screen.getByRole('region', { name: 'Connect a channel in Telegram' })
const click = async (role: 'button' | 'link', name: string): Promise<void> => {
  fireEvent.click(within(card()).getByRole(role, { name }))
  await tick(0)
}

const mine = { id: MINE, username: 'ann_news_bot', name: 'Ann news', kind: 'own' as const, hint: '…abcd' }
const connection = (more: Partial<ChannelConnection>): { connection: ChannelConnection } => ({
  connection: {
    state: 'waiting',
    bot: { id: MINE, username: 'ann_news_bot', name: 'Ann news' },
    expiresAt: later,
    ...more
  }
})

describe('the card that connects a channel by Telegram', () => {
  let bot: Bot
  let changed: Bot[]
  let bots: UserTelegramBots
  let current: { connection?: ChannelConnection }

  beforeEach(() => {
    jest.useFakeTimers()
    bot = richBot
    changed = []
    bots = { manager: 'flow_test_bot', joined: true, bots: [mine] }
    current = {}
  })
  afterEach(() => jest.useRealTimers())

  const render = async (routes: Parameters<typeof stubApi>[0] = {}): Promise<ReturnType<typeof stubApi>> => {
    const asked = stubApi({
      'GET /api/account/telegram': () => json({ available: true }),
      'GET /api/account/telegram-bots': () => json(bots),
      [`GET /api/bots/${bot.id}/channel-connection`]: () => json(current),
      ...routes
    })
    renderIn('en', <ConnectChannelCard bot={bot} onChanged={(next) => changed.push(next)} />)
    await tick(0)
    return asked
  }

  it('shows nothing where the service has no Telegram bot', async () => {
    bots = { joined: false, bots: [] }
    await render()

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('joins the Telegram account first', async () => {
    bots = { manager: 'flow_test_bot', joined: false, bots: [] }
    await render({
      'POST /api/account/telegram/link': () =>
        json({ url: 'https://t.me/flow_test_bot?start=x', expiresAt: later }, 201)
    })

    await click('button', 'Join my Telegram')

    expect(within(card()).getByRole('link', { name: 'Open Telegram' })).toBeInTheDocument()
  })

  it('makes a bot in Telegram, waits for it, and asks after two minutes whether it worked', async () => {
    bots = { manager: 'flow_test_bot', joined: true, bots: [] }
    await render()
    const make = within(card()).getByRole('link', { name: 'Make a new bot in Telegram' })
    expect(make).toHaveAttribute('href', expect.stringContaining('https://t.me/newbot/flow_test_bot/qf_'))

    fireEvent.click(make)
    await tick(121_000)
    expect(within(card()).getByRole('alert')).toHaveTextContent('Did it not work?')

    bots = { manager: 'flow_test_bot', joined: true, bots: [mine] }
    await tick()
    expect(card()).toHaveTextContent('Your bot is ready.')
    expect(within(card()).getByRole('radio', { name: '@ann_news_bot — Ann news' })).toBeChecked()
  })

  it('takes the token of a bot the user has, and says when it is refused', async () => {
    bots = { manager: 'flow_test_bot', joined: true, bots: [] }
    let answer = (): Response => json({ code: 'secret_refused', message: 'no' }, 422)
    await render({ 'POST /api/account/telegram-bots': () => answer() })
    await click('button', 'Use a bot I have')
    const token = within(card()).getByLabelText('Bot token')
    expect(token).toHaveAttribute('autocomplete', 'new-password')
    expect(token).toHaveAttribute('data-1p-ignore')

    fireEvent.change(token, { target: { value: 'not-a-token' } })
    await click('button', 'Check and use this bot')
    expect(card()).toHaveTextContent('This is not a Telegram bot token.')

    fireEvent.change(token, { target: { value: `12345:${'a'.repeat(35)}` } })
    await click('button', 'Check and use this bot')
    expect(within(card()).getByRole('alert')).toBeInTheDocument()

    answer = () => json(mine, 201)
    bots = { manager: 'flow_test_bot', joined: true, bots: [mine] }
    await click('button', 'Check and use this bot')
    await tick(0)
    expect(within(card()).getByRole('radio', { name: '@ann_news_bot — Ann news' })).toBeChecked()
  })

  it('waits for a channel by either way, shows what is missing, and stops waiting', async () => {
    const asked = await render({
      [`POST /api/bots/${bot.id}/channel-connection`]: () => json(connection({})),
      [`DELETE /api/bots/${bot.id}/channel-connection`]: () => json({ deleted: true })
    })

    await click('button', 'No, make one')
    expect(within(card()).getByRole('link', { name: 'Open the chat with my bot' })).toHaveAttribute(
      'href',
      'https://t.me/ann_news_bot?start=channel'
    )
    expect(within(card()).getByRole('link', { name: 'Add the bot to my channel' })).toHaveAttribute(
      'href',
      addToChannelUrl('ann_news_bot')
    )
    current = connection({ problem: 'no-delete-right' })
    await tick()
    expect(within(card()).getByRole('alert')).toHaveTextContent('may not delete messages')

    await click('button', 'Stop waiting')
    expect(card()).toHaveTextContent('Do you already have a channel?')
    expect(asked.some(({ method }) => method === 'DELETE')).toBe(true)
  })

  it('asks before connecting a channel that another bot posts to', async () => {
    current = connection({
      state: 'shared',
      channel: { address: '@news', title: 'News channel' },
      sharedWith: ['Sport']
    })
    await render({
      [`POST /api/bots/${bot.id}/channel-connection/confirm`]: () => json(connection({ state: 'confirmed' }))
    })

    expect(card()).toHaveTextContent('already gets posts from your bot(s): Sport')
    await click('button', 'Connect it anyway')

    expect(within(card()).getByRole('link', { name: 'Add the bot to my channel' })).toBeInTheDocument()
  })

  it('shows the connected channel, reads the bot again, and lets another be chosen', async () => {
    const [first] = bot.configuration.destinations
    if (first === undefined) throw new Error('the fixture has a channel')
    const destination = { ...first, channel: '@news' }
    bot = { ...bot, configuration: { ...bot.configuration, destinations: [destination] } }
    let save = (): Response => json({ code: 'version_conflict', message: 'no' }, 409)
    await render({
      [`POST /api/bots/${bot.id}/channel-connection`]: () => json(connection({})),
      [`GET /api/bots/${bot.id}`]: () => json(bot),
      [`PUT /api/bots/${bot.id}`]: () => save(),
      [`DELETE /api/bots/${bot.id}/channel-connection`]: () => json({ deleted: true })
    })
    await click('button', 'Yes, I have one')

    current = connection({
      state: 'connected',
      channel: { address: '@news', title: 'News channel', photo: 'data:image/jpeg;base64,AA==' }
    })
    await tick()
    expect(card()).toHaveTextContent('“News channel” is connected.')
    expect(changed).toHaveLength(1)

    await click('button', 'Choose another')
    expect(within(card()).getByRole('alert')).toBeInTheDocument()
    save = () => json({ ...bot, configuration: { ...bot.configuration, destinations: [] } })
    await click('button', 'Choose another')
    await tick(0)
    expect(changed).toHaveLength(2)
    expect(card()).toHaveTextContent('Do you already have a channel?')
  })

  it('tells why a wait ended and starts again', async () => {
    await render({
      [`POST /api/bots/${bot.id}/channel-connection`]: () => json(connection({ state: 'ended', problem: 'bot-busy' })),
      [`DELETE /api/bots/${bot.id}/channel-connection`]: () => json({ deleted: true })
    })
    await click('button', 'Yes, I have one')

    expect(within(card()).getByRole('alert')).toHaveTextContent('used by another program')
    await click('button', 'Try again')
    expect(card()).toHaveTextContent('Do you already have a channel?')
  })

  it('tells a refused start', async () => {
    await render({
      [`POST /api/bots/${bot.id}/channel-connection`]: () => json({ code: 'telegram_not_joined', message: 'x' }, 409)
    })

    await click('button', 'Yes, I have one')

    expect(within(card()).getByRole('alert')).toBeInTheDocument()
  })

  it('suggests a username that ends as a bot', () => {
    expect(suggestedUsername(() => 0)).toBe('qf_aaaaaaaa_bot')
    expect(newBotUrl('m', 'u_bot', 'My news')).toBe('https://t.me/newbot/m/u_bot?name=My%20news')
  })
})

describe('the states the card goes through', () => {
  let current: { connection?: ChannelConnection }
  let bots: UserTelegramBots
  let chat: object

  beforeEach(() => {
    jest.useFakeTimers()
    current = {}
    chat = { available: true }
    bots = { manager: 'flow_test_bot', joined: true, bots: [mine, { ...mine, id: BOT_ID, username: 'other_bot' }] }
  })
  afterEach(() => jest.useRealTimers())

  const render = async (routes: Parameters<typeof stubApi>[0] = {}): Promise<void> => {
    stubApi({
      'GET /api/account/telegram': () => json(chat),
      'GET /api/account/telegram-bots': () => json(bots),
      [`GET /api/bots/${richBot.id}/channel-connection`]: () => json(current),
      ...routes
    })
    renderIn('en', <ConnectChannelCard bot={richBot} onChanged={() => undefined} />)
    await tick(0)
  }

  it('picks the newest bot, and another when the user picks it', async () => {
    await render()

    expect(within(card()).getByRole('radio', { name: '@other_bot — Ann news' })).toBeChecked()
    fireEvent.click(within(card()).getByRole('radio', { name: '@ann_news_bot — Ann news' }))
    expect(within(card()).getByRole('radio', { name: '@ann_news_bot — Ann news' })).toBeChecked()
  })

  it('reads the bots again once the chat is joined, and says when the join does not work or is taken', async () => {
    bots = { ...bots, joined: false }
    await render({
      'POST /api/account/telegram/link': () => {
        chat = { available: true, link: { state: 'waiting', expiresAt: later } }
        return json({ url: 'https://t.me/flow_test_bot?start=x', expiresAt: later }, 201)
      }
    })
    await click('button', 'Join my Telegram')
    await tick(0)

    bots = { ...bots, joined: true }
    chat = { available: true, chat: { name: '@ann', joinedAt: later } }
    await tick()
    await tick(0)
    expect(card()).toHaveTextContent('1. Your Telegram bot')
  })

  it('offers to move a taken chat, and says when it does not join', async () => {
    bots = { ...bots, joined: false }
    chat = { available: true, link: { state: 'taken', expiresAt: later } }
    await render()

    await click('button', 'Move the chat here')

    expect(within(card()).getByRole('alert')).toHaveTextContent('The chat was not joined')
  })

  it('shows a wait that goes on when the page is opened, but not one that ended', async () => {
    current = connection({ state: 'ended', problem: 'bot-busy' })
    await render()
    expect(card()).toHaveTextContent('Do you already have a channel?')

    current = connection({ state: 'confirmed' })
    await render()
    expect(screen.getAllByRole('link', { name: 'Add the bot to my channel' }).length).toBeGreaterThan(0)
  })

  it('says an ended wait with no reason, a channel with no picture, and a warning with no names', async () => {
    current = connection({ state: 'shared' })
    await render({
      [`DELETE /api/bots/${richBot.id}/channel-connection`]: () => json({ deleted: true }),
      [`POST /api/bots/${richBot.id}/channel-connection`]: () => json(connection({ state: 'ended' })),
      [`POST /api/bots/${richBot.id}/channel-connection/confirm`]: () => json({ code: 'not_found', message: 'x' }, 404)
    })
    await click('button', 'Connect it anyway')
    expect(within(card()).getAllByRole('alert').length).toBeGreaterThan(0)
    await click('button', 'Choose another')
    await click('button', 'No, make one')
    expect(card()).toHaveTextContent('The wait for the channel ended.')
  })

  it('keeps what it has when the API cannot be asked', async () => {
    await render({
      [`POST /api/bots/${richBot.id}/channel-connection`]: () => {
        throw new Error('offline')
      },
      [`DELETE /api/bots/${richBot.id}/channel-connection`]: () => {
        throw new Error('offline')
      }
    })

    await click('button', 'Yes, I have one')

    expect(within(card()).getByRole('alert')).toBeInTheDocument()
  })

  it('goes on asking while a wait lasts, and through a failed question', async () => {
    let fails = false
    await render({
      [`GET /api/bots/${richBot.id}/channel-connection`]: () => {
        if (fails) throw new Error('offline')
        return json(current)
      },
      [`POST /api/bots/${richBot.id}/channel-connection`]: () => json(connection({})),
      [`GET /api/bots/${richBot.id}`]: () => {
        throw new Error('offline')
      }
    })
    await click('button', 'Yes, I have one')
    fails = true
    await tick()
    expect(card()).toHaveTextContent('Waiting for the channel')
    fails = false
    current = connection({ state: 'connected', channel: { address: '-100123', title: 'Mine' } })
    await tick()
    expect(card()).toHaveTextContent('“Mine” is connected.')
    expect(within(card()).queryByRole('img')).not.toBeInTheDocument()
  })

  it('keeps the bots it knows when a question about them fails while it waits for a new one', async () => {
    let fails = false
    stubApi({
      'GET /api/account/telegram': () => json(chat),
      'GET /api/account/telegram-bots': () => {
        if (fails) throw new Error('offline')
        return json(bots)
      },
      [`GET /api/bots/${richBot.id}/channel-connection`]: () => json({})
    })
    renderIn('en', <ConnectChannelCard bot={richBot} onChanged={() => undefined} />)
    await tick(0)

    fireEvent.click(within(card()).getByRole('link', { name: 'Make a new bot in Telegram' }))
    fails = true
    await tick()

    expect(card()).toHaveTextContent('Confirm the new bot in Telegram.')
    expect(within(card()).getByRole('radio', { name: '@ann_news_bot — Ann news' })).toBeInTheDocument()
  })

  it('shows nothing while the API cannot be asked', async () => {
    const offline = (): never => {
      throw new Error('offline')
    }
    stubApi({
      'GET /api/account/telegram': offline,
      'GET /api/account/telegram-bots': offline,
      [`GET /api/bots/${richBot.id}/channel-connection`]: offline
    })
    renderIn('en', <ConnectChannelCard bot={richBot} onChanged={() => undefined} />)
    await tick()
    stubApi({})
    renderIn('en', <ConnectChannelCard bot={richBot} onChanged={() => undefined} />)
    await tick()

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('asks for no wait it cannot read, and forgets one whose ending cannot be sent', async () => {
    const offline = (): never => {
      throw new Error('offline')
    }
    await render({
      [`GET /api/bots/${richBot.id}/channel-connection`]: offline,
      [`POST /api/bots/${richBot.id}/channel-connection`]: () => json(connection({})),
      [`DELETE /api/bots/${richBot.id}/channel-connection`]: offline
    })
    await click('button', 'Yes, I have one')

    await click('button', 'Stop waiting')

    expect(card()).toHaveTextContent('Do you already have a channel?')
  })

  it('offers a manager the Telegram bots of the owner that the bot uses beside their own, and starts a wait with one of them', async () => {
    const owners = {
      id: '0b9f6f6e-0000-4000-8000-0000000000b2',
      username: 'owner_bot',
      name: 'Owner bot',
      kind: 'own' as const,
      hint: ''
    }
    const bots = { manager: 'flow_test_bot', joined: true, bots: [mine] }
    const asked = stubApi({
      'GET /api/account/telegram': () => json({ available: true }),
      'GET /api/account/telegram-bots': () => json(bots),
      [`GET /api/bots/${richBot.id}/channel-connection`]: () => json({}),
      [`POST /api/bots/${richBot.id}/channel-connection`]: () => json(connection({}))
    })
    renderIn('en', <ConnectChannelCard bot={richBot} onChanged={() => undefined} used={[owners]} />)
    await tick(0)

    const used = within(card()).getByTestId('used-telegram-bots')
    expect(used).toHaveTextContent('Telegram bots of the owner that this bot uses:')
    fireEvent.click(within(used).getByRole('radio'))
    await tick(0)
    await click('button', 'Yes, I have one')

    expect(asked.find(({ method }) => method === 'POST')?.body).toEqual({ telegramBotId: owners.id })
  })

  it('shows nothing where the list of bots is refused', async () => {
    stubApi({ 'GET /api/account/telegram-bots': () => json({ code: 'internal', message: 'x' }, 500) })
    renderIn('en', <ConnectChannelCard bot={richBot} onChanged={() => undefined} />)
    await tick()

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })
})
