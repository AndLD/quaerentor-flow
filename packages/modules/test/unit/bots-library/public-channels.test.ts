import { DESTINATION_MODE, NETWORK, type BotConfiguration } from '@quaerentor/contracts'
import {
  CHANNEL_REFUSAL,
  chosenFrom,
  chosenOf,
  offeredChannels,
  snapshotChannelsFrom,
  snapshotChannelsOf,
  stillOffered
} from '../../../src/bots-library/application/public-channels.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

const template = ownerConfiguration.destinations[0]?.template as BotConfiguration['destinations'][number]['template']

const destination = (
  id: string,
  channel: string,
  change: { network?: string; mode?: string } = {}
): BotConfiguration['destinations'][number] =>
  ({
    id,
    network: change.network ?? NETWORK.Telegram,
    channel,
    template,
    mode: change.mode ?? DESTINATION_MODE.Live
  }) as BotConfiguration['destinations'][number]

const configuration = (...destinations: BotConfiguration['destinations']): Pick<BotConfiguration, 'destinations'> => ({
  destinations
})

const INVITE = 'https://t.me/+AbCdEf123456'
const NAMED = destination('news', '@news_channel')
const PRIVATE = destination('club', '-1001234567890')

describe('the Telegram channels that a bot may show on its public page (I-243)', () => {
  describe('which channels are offered', () => {
    it('offers each live Telegram channel and group, by a public name or by an id', () => {
      expect(offeredChannels(configuration(NAMED, PRIVATE))).toEqual([
        { destinationId: 'news', address: '@news_channel', named: true },
        { destinationId: 'club', address: '-1001234567890', named: false }
      ])
    })

    it.each([
      ['a test channel', destination('t', '@test_channel', { mode: DESTINATION_MODE.Test })],
      ['one that is off', destination('o', '@off_channel', { mode: DESTINATION_MODE.Off })],
      ['the personal digest', destination('d', 'digest', { network: NETWORK.Digest })],
      ['a topic of a group', destination('g', '-1001234567890/42')]
    ])('never offers %s', (_name, each) => {
      expect(offeredChannels(configuration(each))).toEqual([])
    })
  })

  describe('switching channels on', () => {
    it('joins a channel with a public name at its name, and shows its @name when none is given', () => {
      const chosen = chosenFrom(configuration(NAMED), [{ destinationId: 'news' }])
      expect(chosen).toEqual({
        ok: true,
        value: [
          { destinationId: 'news', address: '@news_channel', name: '@news_channel', link: 'https://t.me/news_channel' }
        ]
      })
    })

    it('takes the name that the owner gave', () => {
      const chosen = chosenFrom(configuration(NAMED), [{ destinationId: 'news', name: '  The news  ' }])
      expect(chosen).toMatchObject({ ok: true, value: [{ name: 'The news' }] })
    })

    it('joins a private channel at the invitation link of Telegram that its owner gave, with the name they gave', () => {
      const chosen = chosenFrom(configuration(PRIVATE), [{ destinationId: 'club', name: 'The club', link: INVITE }])
      expect(chosen).toEqual({
        ok: true,
        value: [{ destinationId: 'club', address: '-1001234567890', name: 'The club', link: INVITE }]
      })
    })

    it('takes the old form of an invitation link too', () => {
      const chosen = chosenFrom(configuration(PRIVATE), [
        { destinationId: 'club', name: 'Club', link: 'https://t.me/joinchat/AbCdEf123456' }
      ])
      expect(chosen.ok).toBe(true)
    })

    it.each([
      ['an address that is not Telegram’s', 'https://evil.example/+AbCdEf123456'],
      ['a plain http link', 'http://t.me/+AbCdEf123456'],
      ['a link of a channel by name', 'https://t.me/some_channel'],
      ['a link with a query', 'https://t.me/+AbCdEf123456?x=1'],
      ['a link that continues in another host', 'https://t.me.evil.example/+AbCdEf123456'],
      ['a javascript link', 'javascript:alert(1)'],
      ['a relative link', '/+AbCdEf123456']
    ])('refuses %s as the link of a private channel', (_name, link) => {
      expect(chosenFrom(configuration(PRIVATE), [{ destinationId: 'club', name: 'Club', link }])).toEqual({
        ok: false,
        error: CHANNEL_REFUSAL.LinkRefused
      })
    })

    it('asks a private channel for its link and for its name', () => {
      expect(chosenFrom(configuration(PRIVATE), [{ destinationId: 'club', name: 'Club' }])).toEqual({
        ok: false,
        error: CHANNEL_REFUSAL.LinkNeeded
      })
      expect(chosenFrom(configuration(PRIVATE), [{ destinationId: 'club', link: INVITE }])).toEqual({
        ok: false,
        error: CHANNEL_REFUSAL.NameNeeded
      })
    })

    it('takes no link for a channel with a public name: it is joined by its name and by nothing else', () => {
      expect(chosenFrom(configuration(NAMED), [{ destinationId: 'news', link: INVITE }])).toEqual({
        ok: false,
        error: CHANNEL_REFUSAL.LinkRefused
      })
    })

    it('refuses a destination that is not a live Telegram channel of the bot, and one named twice', () => {
      const test = destination('t', '@test_channel', { mode: DESTINATION_MODE.Test })
      expect(chosenFrom(configuration(NAMED, test), [{ destinationId: 't' }])).toEqual({
        ok: false,
        error: CHANNEL_REFUSAL.NotOffered
      })
      expect(chosenFrom(configuration(NAMED), [{ destinationId: 'nothing' }])).toEqual({
        ok: false,
        error: CHANNEL_REFUSAL.NotOffered
      })
      expect(chosenFrom(configuration(NAMED), [{ destinationId: 'news' }, { destinationId: 'news' }])).toEqual({
        ok: false,
        error: CHANNEL_REFUSAL.Repeated
      })
    })

    it('takes no other channel of the bot into the name that the owner typed', () => {
      const chosen = chosenFrom(configuration(NAMED, PRIVATE), [
        { destinationId: 'club', name: 'Club, also https://t.me/news_channel and -1001234567890', link: INVITE }
      ])
      // The channel's own address is the chosen one's to show; another channel of the bot is never in the name
      expect(chosen).toMatchObject({ ok: true, value: [{ name: expect.not.stringContaining('news_channel') }] })
    })

    it('takes the address of a private channel out of its own name, which a public name is not', () => {
      const chosen = chosenFrom(configuration(NAMED, PRIVATE), [
        { destinationId: 'club', name: 'Club -1001234567890', link: INVITE },
        { destinationId: 'news', name: 'News @news_channel' }
      ])
      expect(chosen).toMatchObject({
        ok: true,
        value: [{ name: 'Club [channel]' }, { name: 'News @news_channel' }]
      })
    })

    it('takes a channel that the bot got after the name was typed out of the name when the snapshot is made', () => {
      const chosen = [
        {
          destinationId: 'news',
          address: '@news_channel',
          name: 'News, also @later_channel',
          link: 'https://t.me/news_channel'
        }
      ]
      const later = destination('later', '@later_channel')
      expect(snapshotChannelsFrom(chosen, configuration(NAMED, later))[0]?.name).toBe('News, also [channel]')
    })

    it('shortens a name that is too long', () => {
      const chosen = chosenFrom(configuration(NAMED), [{ destinationId: 'news', name: 'x'.repeat(64) }])
      expect(chosen).toMatchObject({ ok: true, value: [{ name: 'x'.repeat(64) }] })
    })
  })

  describe('what stays shown', () => {
    const chosen = [
      { destinationId: 'news', address: '@news_channel', name: 'News', link: 'https://t.me/news_channel' },
      { destinationId: 'club', address: '-1001234567890', name: 'Club', link: INVITE }
    ]

    it('keeps the channels that are still live channels of the bot at the address they were chosen at', () => {
      expect(stillOffered(chosen, configuration(NAMED, PRIVATE)).map(({ destinationId }) => destinationId)).toEqual([
        'news',
        'club'
      ])
    })

    it('drops a channel that was taken off the bot, put out of live, or given another address', () => {
      const away = destination('club', '-1001234567890', { mode: DESTINATION_MODE.Test })
      const moved = destination('news', '@another_channel')
      expect(stillOffered(chosen, configuration(NAMED, away))).toHaveLength(1)
      expect(stillOffered(chosen, configuration(moved, PRIVATE)).map(({ destinationId }) => destinationId)).toEqual([
        'club'
      ])
      expect(stillOffered(chosen, configuration())).toEqual([])
    })

    it('puts into a snapshot the name and the link, never the address of the channel', () => {
      const made = snapshotChannelsFrom(chosen, configuration(NAMED, PRIVATE))
      expect(made).toEqual([
        { id: 'news', address: '@news_channel', name: 'News', link: 'https://t.me/news_channel' },
        { id: 'club', address: '-1001234567890', name: 'Club', link: INVITE }
      ])
      expect(JSON.stringify(made.map(({ id, name, link }) => ({ id, name, link })))).not.toContain('-1001234567890')
    })
  })

  describe('what is read back', () => {
    it('reads what the store gave, and nothing that cannot be read', () => {
      expect(chosenOf('nonsense')).toEqual([])
      expect(chosenOf([{ destinationId: 1 }])).toEqual([])
      expect(snapshotChannelsOf(null)).toEqual([])
    })

    it('drops a channel whose link is not a link of Telegram, so that no stored value leads anywhere else', () => {
      const stored = [
        { destinationId: 'a', address: '@a_channel', name: 'A', link: 'https://evil.example/' },
        { destinationId: 'b', address: '@b_channel', name: 'B', link: 'https://t.me/b_channel' }
      ]
      expect(chosenOf(stored).map(({ destinationId }) => destinationId)).toEqual(['b'])
      expect(snapshotChannelsOf([{ id: 'a', name: 'A', link: 'https://evil.example/' }])).toEqual([])
    })
  })
})
