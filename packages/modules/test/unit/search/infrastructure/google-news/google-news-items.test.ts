import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createTimeWindow } from '@quaerentor/kernel'
import { googleNewsOf } from '../../../../../src/search/infrastructure/google-news/google-news-items.js'
import { ageOf } from '../../../../../src/search/infrastructure/google-news/google-news-searcher.js'
import { rssItemsOf, type RssItem } from '../../../../../src/search/infrastructure/rss/rss-feed.js'
import { FIXTURES } from '../../../../support/search/stubs/replay-stub.js'

const day = createTimeWindow(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-05T00:00:00Z'))
const item = (changes: Partial<RssItem> = {}): RssItem => ({
  title: 'Уряд ухвалив зміни до податкового кодексу - Новини',
  link: 'https://news.google.com/rss/articles/CBMiExample?oc=5',
  pubDate: 'Fri, 04 Dec 2026 10:00:00 GMT',
  description: '<a href="https://news.google.com/rss/articles/CBMiExample?oc=5">Уряд…</a>',
  source: { url: 'https://www.news.example.ua', name: 'Новини' },
  ...changes
})

describe('googleNewsOf', () => {
  it('gives the news of a saved feed newest first, each titled without its outlet, with Google’s link and the outlet’s domain', () => {
    const news = googleNewsOf(rssItemsOf(readFileSync(join(FIXTURES, 'google-news/feed.xml'), 'utf8')), day)

    expect(news.map(({ source, publishedAt }) => [source, publishedAt.toISOString()])).toEqual([
      ['firtka.if.ua', '2026-12-04T22:34:46.000Z'],
      ['sud.ua', '2026-12-04T20:54:00.000Z'],
      ['amp.kiev.politeka.net', '2026-12-04T16:30:00.000Z'],
      ['tsn.ua', '2026-12-04T14:32:31.000Z'],
      ['www.obozrevatel.com', '2026-12-04T13:25:00.000Z'],
      ['suspilne.media', '2026-12-04T09:34:36.000Z']
    ])
    expect(news[1]?.link).toMatch(/^https:\/\/news\.google\.com\/rss\/articles\//)
    expect({ ...news[1], link: '' }).toEqual({
      title: 'Троє дітей не гарантують відстрочку від мобілізації: у ТЦК пояснили, коли батька можуть призвати',
      link: '',
      source: 'sud.ua',
      summary: '',
      publishedAt: new Date('2026-12-04T20:54:00Z')
    })
    expect(news.find(({ source }) => source === 'www.obozrevatel.com')?.title).toBe(
      'Як перевірити зняття з розшуку ТЦК: детальне пояснення'
    )
  })

  it('keeps a title that does not end with its outlet’s name as it is', () => {
    const [news] = googleNewsOf([item({ title: 'Уряд ухвалив зміни - Інше видання' })], day)
    expect(news?.title).toBe('Уряд ухвалив зміни - Інше видання')
  })

  it('keeps only the news published inside the window', () => {
    const news = googleNewsOf(
      [
        item({ pubDate: 'Thu, 03 Dec 2026 23:59:59 GMT' }),
        item({ pubDate: 'Fri, 04 Dec 2026 00:00:00 GMT' }),
        item({ pubDate: 'Sat, 05 Dec 2026 00:00:00 GMT' })
      ],
      day
    )
    expect(news.map(({ publishedAt }) => publishedAt.toISOString())).toEqual(['2026-12-04T00:00:00.000Z'])
  })

  it.each([
    ['no title', { title: undefined }],
    ['a title of the outlet’s name alone', { title: ' - Новини' }],
    ['no link', { link: undefined }],
    ['a link that is not to a web page', { link: 'mailto:news@example.ua' }],
    ['a link that is not a link', { link: 'статті' }],
    ['no outlet', { source: undefined }],
    ['an outlet whose address is not a web one', { source: { url: 'ftp://news.example.ua', name: 'Новини' } }],
    ['no time', { pubDate: undefined }],
    ['a time that is not a date', { pubDate: 'учора' }]
  ])('drops an item with %s', (_case, changes) => {
    expect(googleNewsOf([item(changes as Partial<RssItem>)], day)).toEqual([])
  })
})

describe('ageOf', () => {
  it.each([
    ['a day', '2026-12-04T00:00:00Z', '2026-12-05T00:00:00Z', 'when:1d'],
    ['half a day', '2026-12-04T12:00:00Z', '2026-12-05T00:00:00Z', 'when:1d'],
    ['an empty window', '2026-12-04T12:00:00Z', '2026-12-04T12:00:00Z', 'when:1d'],
    ['two days and an hour', '2026-12-02T23:00:00Z', '2026-12-05T00:00:00Z', 'when:3d']
  ])('asks for the whole days that hold %s', (_case, from, to, age) => {
    expect(ageOf(createTimeWindow(new Date(from), new Date(to)))).toBe(age)
  })
})
