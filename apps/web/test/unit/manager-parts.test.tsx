import type { BotGift } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import { GiftsCard } from '../../src/components/bots/sharing/gifts-card'
import { readBotGifts, readBotTelegramBots } from '../../src/lib/bots/read-gifts'
import { richBot } from './bot-fixture'
import { renderIn } from './render'

const mockGet = jest.fn<unknown, [string]>()
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))

const at = '2026-12-27T10:00:00.000Z'

describe('what guests gave to a bot (task I-233)', () => {
  const destination = richBot.configuration.destinations[0]
  if (destination === undefined) throw new Error('The rich bot has a channel')
  const gifts: BotGift[] = [
    { kind: 'channel_token', ref: destination.id, by: 'm***@e***.com', at },
    { kind: 'channel_token', ref: 'gone-channel', by: null, at },
    { kind: 'api_key', ref: 'tavily', by: 'm***@e***.com', at },
    { kind: 'request_secret', ref: 'API_KEY', by: 'm***@e***.com', at }
  ]

  it('lists each by what it is, with who gave it and a former guest by none, and no value', () => {
    renderIn('en', <GiftsCard gifts={gifts} bot={richBot} kinds={['channel_token', 'api_key', 'request_secret']} />)

    const list = screen.getByTestId('gifts')
    expect(list).toHaveTextContent(`Token of the channel ${destination.channel}`)
    expect(list).toHaveTextContent('Token of the channel gone-channel')
    expect(list).toHaveTextContent('Own key of the provider “tavily”')
    expect(list).toHaveTextContent('Key of data requests “API_KEY”')
    expect(list).toHaveTextContent('Given by m***@e***.com')
    expect(list).toHaveTextContent('Given by a former guest')
  })

  it('shows nothing where nothing of its kinds was given', () => {
    renderIn('en', <GiftsCard gifts={gifts} bot={richBot} kinds={[]} />)

    expect(screen.queryByTestId('gifts')).toBeNull()
  })

  it('is read from the API by the owner and a manager, with the Telegram bots of the owner that the bot uses', async () => {
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path.endsWith('/gifts')
          ? { gifts }
          : { bots: [{ id: 'one', username: 'bot_one', name: 'Bot one', kind: 'own', hint: '' }] },
        response: { status: 200 }
      })
    )

    expect(await readBotGifts('bot')).toEqual(gifts)
    expect(await readBotTelegramBots('bot')).toEqual([
      { id: 'one', username: 'bot_one', name: 'Bot one', kind: 'own', hint: '' }
    ])
  })
})
