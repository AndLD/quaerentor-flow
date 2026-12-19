import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createTimeWindow } from '@quaerentor/kernel'
import { feedItemsOf } from '../../../../../src/search/infrastructure/rss/rss-feed.js'
import { feedCandidatesOf } from '../../../../../src/search/infrastructure/rss/rss-feed-candidates.js'
import { MAX_SUMMARY_LENGTH } from '../../../../../src/search/infrastructure/tavily/tavily-results.js'
import { FIXTURES } from '../../../../support/search/stubs/replay-stub.js'

const fixture = (path: string): string => readFileSync(join(FIXTURES, path), 'utf8')
const day = createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-02T00:00:00Z'))

describe('feedCandidatesOf', () => {
  it('gives the items of an outlet’s RSS feed inside the window, newest first, with the article’s link, the summary without markup and the feed as the finder', () => {
    const news = feedCandidatesOf(feedItemsOf(fixture('rss/outlet-feed.xml')), 'news.example.ua', day)

    expect(news).toEqual([
      {
        title: 'Курс гривні на міжбанку зміцнився',
        link: 'https://news.example.ua/news/2026/12/01/7500002/',
        source: 'news.example.ua',
        summary: 'Долар подешевшав на 10 копійок.',
        publishedAt: new Date('2026-12-01T14:05:00Z'),
        finder: 'rss:news.example.ua'
      },
      {
        title: 'НБУ зберіг облікову ставку',
        link: 'https://news.example.ua/news/2026/12/01/7500001/',
        source: 'news.example.ua',
        summary: 'Правління Національного банку залишило ставку без змін.',
        publishedAt: new Date('2026-12-01T12:30:00Z'),
        finder: 'rss:news.example.ua'
      },
      {
        title: 'Мобілізація: нові правила відстрочки',
        link: 'https://news.example.ua/news/2026/12/01/7500003/',
        source: 'news.example.ua',
        summary: 'Уряд змінив перелік підстав.',
        publishedAt: new Date('2026-12-01T07:15:00Z'),
        finder: 'rss:news.example.ua'
      }
    ])
  })

  it('gives the entries of an Atom feed: the time of publication, else of update, and the summary, else the content', () => {
    const news = feedCandidatesOf(feedItemsOf(fixture('rss/outlet-feed-atom.xml')), 'media.example.ua', day)

    expect(
      news.map(({ title, link, summary, publishedAt }) => [title, link, summary, publishedAt.toISOString()])
    ).toEqual([
      [
        'Оновлена новина про ЗСУ',
        'https://media.example.ua/articles/2',
        'Новий пакет допомоги.',
        '2026-12-01T14:00:00.000Z'
      ],
      [
        'Пенсії & соцвиплати: що зміниться',
        'https://media.example.ua/articles/1',
        'Пенсійний фонд пояснив',
        '2026-12-01T12:00:00.000Z'
      ]
    ])
  })

  it('keeps the start of the window and leaves out its end', () => {
    const at = (pubDate: string): { title: string; link: string; pubDate: string } => ({
      title: pubDate,
      link: 'https://news.example.ua/a',
      pubDate
    })
    const news = feedCandidatesOf([at('2026-12-01T00:00:00Z'), at('2026-12-02T00:00:00Z')], 'news.example.ua', day)

    expect(news.map(({ title }) => title)).toEqual(['2026-12-01T00:00:00Z'])
  })

  it.each([
    ['no title', { link: 'https://news.example.ua/a', pubDate: '2026-12-01T10:00:00Z' }],
    [
      'a title of markup only',
      { title: '<b></b>', link: 'https://news.example.ua/a', pubDate: '2026-12-01T10:00:00Z' }
    ],
    ['no link', { title: 'Новина', pubDate: '2026-12-01T10:00:00Z' }],
    ['a link that is not to a web page', { title: 'Новина', link: 'mailto:a@b.ua', pubDate: '2026-12-01T10:00:00Z' }],
    ['a link that is not an address', { title: 'Новина', link: 'стаття', pubDate: '2026-12-01T10:00:00Z' }],
    ['no time', { title: 'Новина', link: 'https://news.example.ua/a' }],
    ['a time that is not one', { title: 'Новина', link: 'https://news.example.ua/a', pubDate: 'учора' }]
  ])('drops an item with %s', (_case, item) => {
    expect(feedCandidatesOf([item], 'news.example.ua', day)).toEqual([])
  })

  it('cuts a long summary as Tavily’s content is', () => {
    const [news] = feedCandidatesOf(
      [
        {
          title: 'Новина',
          link: 'https://news.example.ua/a',
          pubDate: '2026-12-01T10:00:00Z',
          description: 'слово '.repeat(200)
        }
      ],
      'news.example.ua',
      day
    )
    expect(news?.summary).toHaveLength(MAX_SUMMARY_LENGTH)
  })
})
