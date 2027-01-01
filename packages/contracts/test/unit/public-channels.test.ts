import {
  isJoinLink,
  MAX_PUBLIC_CHANNELS,
  publicChannelInputSchema,
  publicChannelLinkOf,
  publicChannelsInputSchema,
  TELEGRAM_INVITE_LINK
} from '../../src/index.js'

describe('the Telegram channels on the public page of a bot (I-243)', () => {
  it('joins a channel with a public name by its name, with or without the at sign', () => {
    expect(publicChannelLinkOf('@energy_news')).toBe('https://t.me/energy_news')
    expect(publicChannelLinkOf('energy_news')).toBe('https://t.me/energy_news')
  })

  it.each(['https://t.me/+AbCdEfGh12345678', 'https://t.me/joinchat/AbCdEfGh12345678', 'https://t.me/energy_news'])(
    'leads a visitor to %s',
    (link) => {
      expect(isJoinLink(link)).toBe(true)
    }
  )

  it.each([
    'http://t.me/energy_news',
    'https://t.me/+short',
    'https://t.me/energy_news/12',
    'https://t.me.evil.example/energy_news',
    'https://example.com/+AbCdEfGh12345678',
    'javascript:alert(1)',
    'https://t.me/1bad',
    ''
  ])('never leads a visitor to %s', (link) => {
    expect(isJoinLink(link)).toBe(false)
  })

  it('knows an invitation link of Telegram by its two forms', () => {
    expect(TELEGRAM_INVITE_LINK.test('https://t.me/+AbCdEfGh12345678')).toBe(true)
    expect(TELEGRAM_INVITE_LINK.test('https://t.me/energy_news')).toBe(false)
  })

  it('takes a channel with an id, and a name and a link when it has them, and nothing else', () => {
    const id = 'news'

    expect(publicChannelInputSchema.safeParse({ destinationId: id }).success).toBe(true)
    expect(
      publicChannelInputSchema.safeParse({ destinationId: id, name: ' News ', link: 'https://t.me/+AbCdEfGh12345678' })
    ).toMatchObject({ success: true, data: { name: 'News' } })
    expect(publicChannelInputSchema.safeParse({ destinationId: id, extra: 1 }).success).toBe(false)
    expect(publicChannelInputSchema.safeParse({ destinationId: id, name: 'x'.repeat(200) }).success).toBe(false)
  })

  it('takes at most the channels that a page may show', () => {
    const one = { destinationId: 'news' }

    expect(publicChannelsInputSchema.safeParse(Array.from({ length: MAX_PUBLIC_CHANNELS }, () => one)).success).toBe(
      true
    )
    expect(
      publicChannelsInputSchema.safeParse(Array.from({ length: MAX_PUBLIC_CHANNELS + 1 }, () => one)).success
    ).toBe(false)
  })
})
