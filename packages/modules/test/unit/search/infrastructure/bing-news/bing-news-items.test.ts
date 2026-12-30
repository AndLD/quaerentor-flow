import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createTimeWindow } from '@quaerentor/kernel'
import { articleAddressOf, bingNewsOf } from '../../../../../src/search/infrastructure/bing-news/bing-news-items.js'
import { intervalOf } from '../../../../../src/search/infrastructure/bing-news/bing-news-searcher.js'
import { NotAFeed, rssItemsOf, type RssItem } from '../../../../../src/search/infrastructure/rss/rss-feed.js'

const FIXTURES = join(import.meta.dirname, '../../../../fixtures/bing-news')
const day = createTimeWindow(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-05T00:00:00Z'))

/** A link of Bing News that carries `article` as the address of the article, as the feed's links do. */
const linkOf = (article: string | undefined): string =>
  `http://www.bing.com/news/apiclick.aspx?ref=FexRss&aid=&tid=abc&${article === undefined ? '' : `url=${encodeURIComponent(article)}&`}c=1&mkt=uk-ua`

const item = (changes: Partial<RssItem> = {}): RssItem => ({
  title: 'Уряд ухвалив зміни до бюджету',
  link: linkOf('https://www.example.ua/news/budget'),
  pubDate: 'Fri, 04 Dec 2026 10:00:00 GMT',
  description: 'Уряд ухвалив зміни, ...',
  ...changes
})

describe('bingNewsOf', () => {
  it('gives the items of a saved feed that are in the window, newest first, each with the article’s own address, its host and its snippet', () => {
    const news = bingNewsOf(rssItemsOf(readFileSync(join(FIXTURES, 'feed.xml'), 'utf8')), day)

    expect(news).toEqual([
      {
        title: 'Парламент розглянув закон про мобілізацію',
        link: 'https://www.msn.com/uk-ua/news/other/parlament-rozglyanuv-zakon/ar-AA1abcde',
        source: 'www.msn.com',
        summary: 'Народні депутати розглянули законопроєкт, ...',
        publishedAt: new Date('2026-12-04T14:30:00Z')
      },
      {
        title: 'Уряд ухвалив зміни до бюджету',
        link: 'https://www.example.ua/news/budget-2027/?utm_source=bing',
        source: 'www.example.ua',
        summary: 'Уряд ухвалив зміни до державного бюджету на 2027 рік, ...',
        publishedAt: new Date('2026-12-04T10:00:00Z')
      }
    ])
  })

  it('leaves out an item that carries no address of an article, and never gives Bing’s own link', () => {
    const news = bingNewsOf([item({ link: linkOf(undefined) }), item({ link: undefined }), item()], day)

    expect(news).toHaveLength(1)
    expect(news[0]?.link).toBe('https://www.example.ua/news/budget')
    expect(news.some(({ link }) => link.includes('bing.com'))).toBe(false)
  })

  it.each([
    ['Bing itself', 'https://www.bing.com/search?q=news'],
    ['a name under Bing', 'https://cc.bing.com/page'],
    ['a private address', 'https://10.0.0.5/news'],
    ['a loopback address', 'http://127.0.0.1/news'],
    ['the metadata address', 'http://169.254.169.254/latest/meta-data/'],
    ['an address of IPv6 that is a loopback', 'http://[::1]/news'],
    ['a name of the machine alone', 'http://localhost/news'],
    ['a name with no dot', 'http://intranet/news'],
    ['a name that stands for a network', 'https://printer.local/news'],
    ['an address with credentials', 'https://user:secret@www.example.ua/news'],
    ['an address that is not of a web page', 'javascript:alert(1)'],
    ['an address of a file', 'file:///etc/passwd'],
    ['a text that is no address', 'not an address']
  ])('leaves out an item whose article address is %s (checked as any address from outside)', (_case, article) => {
    expect(bingNewsOf([item({ link: linkOf(article) })], day)).toEqual([])
  })

  it('takes an article over plain HTTP, as the feeds of outlets are taken, and an address of a public number', () => {
    const news = bingNewsOf(
      [
        item({ link: linkOf('http://www.example.ua/news/plain') }),
        item({ link: linkOf('https://93.184.216.34/news/number'), title: 'By number' })
      ],
      day
    )
    expect(news.map(({ link }) => link).sort()).toEqual([
      'http://www.example.ua/news/plain',
      'https://93.184.216.34/news/number'
    ])
  })

  it('refuses an address that is too long', () => {
    expect(articleAddressOf(linkOf(`https://www.example.ua/${'a'.repeat(2100)}`))).toBeUndefined()
  })

  it('holds each item to the window by its own date, the first moment in and the last out', () => {
    const news = bingNewsOf(
      [
        item({ pubDate: 'Thu, 03 Dec 2026 23:59:59 GMT', link: linkOf('https://www.example.ua/a') }),
        item({ pubDate: 'Fri, 04 Dec 2026 00:00:00 GMT', link: linkOf('https://www.example.ua/b') }),
        item({ pubDate: 'Sat, 05 Dec 2026 00:00:00 GMT', link: linkOf('https://www.example.ua/c') }),
        item({ pubDate: 'Mon, 03 Feb 2020 08:00:00 GMT', link: linkOf('https://www.example.ua/old') })
      ],
      day
    )
    expect(news.map(({ link }) => link)).toEqual(['https://www.example.ua/b'])
  })

  it.each([
    ['no date', { pubDate: undefined }],
    ['a date that is not one', { pubDate: 'yesterday' }],
    ['no title', { title: undefined }],
    ['a title that is only markup', { title: '<b> </b>' }]
  ])('leaves out an item with %s', (_case, changes) => {
    expect(bingNewsOf([item(changes as Partial<RssItem>)], day)).toEqual([])
  })

  it('takes the markup out of a title and a snippet, and cuts a long snippet', () => {
    const [news] = bingNewsOf(
      [item({ title: 'A <b>bold</b>  title', description: `<p>${'word '.repeat(300)}</p>` })],
      day
    )
    expect(news?.title).toBe('A bold title')
    expect(news?.summary.length).toBe(500)
    expect(news?.summary).not.toContain('<')
  })

  it('gives an item with no snippet an empty summary', () => {
    const [news] = bingNewsOf([item({ description: undefined })], day)
    expect(news?.summary).toBe('')
  })

  it('reads a feed with no items as no news, and refuses a page and a feed cut short', () => {
    expect(bingNewsOf(rssItemsOf('<rss version="2.0"><channel><title>t</title></channel></rss>'), day)).toEqual([])
    expect(() => rssItemsOf(readFileSync(join(FIXTURES, 'page.html'), 'utf8'))).toThrow(NotAFeed)
    expect(() => rssItemsOf(readFileSync(join(FIXTURES, 'feed-cut.xml'), 'utf8'))).toThrow(NotAFeed)
  })
})

describe('the age that a search asks Bing for', () => {
  it.each([
    ['a day', 1, 7],
    ['less than a day', 0.5, 7],
    ['two days', 2, 8],
    ['a week', 7, 8],
    ['eight days', 8, 9]
  ])('is the smallest that holds a window of %s', (_case, days, interval) => {
    const from = new Date('2026-12-01T00:00:00Z')
    expect(intervalOf(createTimeWindow(from, new Date(from.getTime() + days * 24 * 60 * 60 * 1000)))).toBe(interval)
  })
})
