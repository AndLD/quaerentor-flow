import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import {
  CHANNEL_ADDRESS,
  CHANNEL_MARK,
  ownChannelsPattern,
  withoutOwnChannels
} from '../../../src/bots-library/application/own-channels.js'

const telegram = (channel: string): { network: string; channel: string } => ({ network: NETWORK.Telegram, channel })
const taken = (text: string, ...channels: string[]): string =>
  withoutOwnChannels(text, ownChannelsPattern(channels.map(telegram)))

describe('the own channels of a bot, taken out of its texts by their exact names (I-193)', () => {
  it.each([
    ['write to @my_channel today', `write to ${CHANNEL_MARK} today`],
    ['write to @MY_CHANNEL today', `write to ${CHANNEL_MARK} today`],
    ['https://t.me/my_channel', CHANNEL_MARK],
    ['t.me/my_channel/123', CHANNEL_MARK],
    ['see http://www.telegram.me/s/my_channel/9 now', `see ${CHANNEL_MARK} now`],
    ['telegram.dog/my_channel', CHANNEL_MARK],
    ['tg://resolve?domain=my_channel&post=5', CHANNEL_MARK],
    ['a @my_channel, b @my_channel.', `a ${CHANNEL_MARK}, b ${CHANNEL_MARK}.`],
    ['https://my_channel.t.me', CHANNEL_MARK],
    ['https://t.me/boost/my_channel', CHANNEL_MARK],
    ['https://user@t.me/my_channel', CHANNEL_MARK],
    ['https://t.me:443/my_channel', CHANNEL_MARK],
    ['tg://resolve?post=5&domain=my_channel', CHANNEL_MARK],
    ['tg:resolve?domain=my_channel', CHANNEL_MARK],
    ['https://api.example/send?chat_id=%40my_channel', `https://api.example/send?chat_id=${CHANNEL_MARK}`]
  ])('takes out %s', (text, expected) => {
    expect(taken(text, '@my_channel')).toBe(expected)
  })

  it.each([
    ['-1001234567890', CHANNEL_MARK],
    ['https://t.me/c/1234567890/55', CHANNEL_MARK],
    ['tg://privatepost?channel=1234567890&post=7', CHANNEL_MARK],
    ['the number 1234567890 alone', 'the number 1234567890 alone'],
    ['-10012345678901 is another', '-10012345678901 is another']
  ])('takes out the id of a group: %s', (text, expected) => {
    expect(taken(text, '-1001234567890/42')).toBe(expected)
  })

  it('leaves what is not exactly a channel of the bot: other names, longer names, hosts that merely end alike, emails, keys, addresses', () => {
    const untouched = [
      '@my_channel_two and @other',
      'https://t.me/my_channel_two',
      'https://not-t.me/my_channel',
      'ann@my_channel.example',
      'https://news.example/a?key=ABC123',
      'token=abc123 sk-abcdefghijklmnop1234'
    ]

    for (const text of untouched) expect(taken(text, '@my_channel')).toBe(text)
  })

  it('takes out every channel of the bot, in every text of a structure, and none from a key', () => {
    const settings = { a: ['x @one', { b: 'https://t.me/two/1' }], one: 'keys are not touched', n: 5, ok: true }

    expect(withoutOwnChannels(settings, ownChannelsPattern([telegram('@one'), telegram('@two')]))).toEqual({
      a: [`x ${CHANNEL_MARK}`, { b: CHANNEL_MARK }],
      one: 'keys are not touched',
      n: 5,
      ok: true
    })
  })

  it('keeps a setting that must be an address a valid one, whatever was in it', () => {
    const settings = {
      link: 'https://t.me/my_channel/12',
      media: { url: 't.me/my_channel' },
      other: 'https://t.me/my_channel'
    }

    expect(withoutOwnChannels(settings, ownChannelsPattern([telegram('@my_channel')]))).toEqual({
      link: CHANNEL_ADDRESS,
      media: { url: CHANNEL_ADDRESS },
      other: CHANNEL_MARK
    })
    expect(URL.canParse(CHANNEL_ADDRESS)).toBe(true)
  })

  it('does nothing for a bot with no channel of its own, and the digest names no address', () => {
    expect(ownChannelsPattern([])).toBeNull()
    expect(ownChannelsPattern([{ network: NETWORK.Digest, channel: DIGEST_CHANNEL }])).toBeNull()
    expect(withoutOwnChannels('@someone', null)).toBe('@someone')
  })
})
