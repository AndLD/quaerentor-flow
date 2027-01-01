import { jest } from '@jest/globals'
import { ChannelJoin, type ChannelPressStore, isPress } from '../../../src/bots-library/application/channel-join.js'

const BOT = '00000000-0000-4000-8000-0000000000b1'
const CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const visit = (
  change: { method?: string; userAgent?: string | undefined; purpose?: string } = {}
): { method: string; userAgent: string | undefined; purpose: string | undefined } => ({
  method: change.method ?? 'GET',
  userAgent: 'userAgent' in change ? change.userAgent : CHROME,
  purpose: change.purpose
})

describe('the press of the button of a channel (I-243)', () => {
  describe('which visits are a person’s press', () => {
    it('counts a plain GET of a browser', () => {
      expect(isPress(visit())).toBe(true)
    })

    it.each([
      ['Googlebot', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'],
      ['Telegram’s preview of a link', 'TelegramBot (like TwitterBot)'],
      ['Facebook’s', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'],
      ['WhatsApp’s', 'WhatsApp/2.23.20.0 A'],
      ['Slack’s', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)'],
      ['Discord’s', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'],
      ['a script', 'python-requests/2.31.0'],
      ['curl', 'curl/8.4.0'],
      ['a headless browser', 'Mozilla/5.0 HeadlessChrome/120.0.0.0 Safari/537.36'],
      ['a monitor', 'UptimeRobot/2.0']
    ])('does not count %s', (_name, userAgent) => {
      expect(isPress(visit({ userAgent }))).toBe(false)
    })

    it('does not count a visit with no agent, a HEAD, or a fetch ahead of the press', () => {
      expect(isPress(visit({ userAgent: undefined }))).toBe(false)
      expect(isPress(visit({ userAgent: '  ' }))).toBe(false)
      expect(isPress(visit({ method: 'HEAD' }))).toBe(false)
      expect(isPress(visit({ purpose: 'prefetch' }))).toBe(false)
      expect(isPress(visit({ purpose: 'preview' }))).toBe(false)
    })
  })

  describe('where it leads', () => {
    const setup = (
      link: string | null
    ): { join: ChannelJoin; count: jest.Mock<ChannelPressStore['count']>; warn: jest.Mock } => {
      const count = jest.fn<ChannelPressStore['count']>().mockResolvedValue(undefined)
      const warn = jest.fn()
      const join = new ChannelJoin(
        { channelLink: () => Promise.resolve(link) },
        { count },
        { now: () => new Date('2027-01-09T23:30:00Z') },
        { warn }
      )
      return { join, count, warn }
    }

    it('gives the link stored for the channel and counts the press once, for the day of the press in UTC', async () => {
      const { join, count } = setup('https://t.me/news_channel')
      expect(await join.join(BOT, 'news', visit())).toBe('https://t.me/news_channel')
      expect(count).toHaveBeenCalledTimes(1)
      expect(count).toHaveBeenCalledWith(BOT, 'news', '2027-01-09')
    })

    it('gives the same link to a crawler and counts nothing', async () => {
      const { join, count } = setup('https://t.me/news_channel')
      expect(await join.join(BOT, 'news', visit({ userAgent: 'Googlebot/2.1' }))).toBe('https://t.me/news_channel')
      expect(count).not.toHaveBeenCalled()
    })

    it('gives nothing and counts nothing for a channel that is not shown', async () => {
      const { join, count } = setup(null)
      expect(await join.join(BOT, 'gone', visit())).toBeNull()
      expect(count).not.toHaveBeenCalled()
    })

    it.each(['https://evil.example/', 'http://t.me/news_channel', 'javascript:alert(1)', '//evil.example'])(
      'never leads to %s, whatever was stored',
      async (link) => {
        const { join, count } = setup(link)
        expect(await join.join(BOT, 'news', visit())).toBeNull()
        expect(count).not.toHaveBeenCalled()
      }
    )

    it('leads on when a press cannot be counted, and says so in the log', async () => {
      const { join, count, warn } = setup('https://t.me/news_channel')
      count.mockRejectedValue(new Error('the store is down'))
      expect(await join.join(BOT, 'news', visit())).toBe('https://t.me/news_channel')
      expect(warn).toHaveBeenCalledTimes(1)
    })
  })
})
