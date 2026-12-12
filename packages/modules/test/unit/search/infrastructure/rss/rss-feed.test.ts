import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { feedItemsOf, NotAFeed, rssItemsOf } from '../../../../../src/search/infrastructure/rss/rss-feed.js'
import { FIXTURES } from '../../../../support/search/stubs/replay-stub.js'

const fixture = (path: string): string => readFileSync(join(FIXTURES, path), 'utf8')
const feedOf = (items: string): string =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>Стрічка</title>${items}</channel></rss>`

describe('rssItemsOf', () => {
  it('reads every item of a saved Google News feed, with the outlet of each', () => {
    const items = rssItemsOf(fixture('google-news/feed.xml'))

    expect(items).toHaveLength(6)
    const { link, description, ...first } = items[0] ?? {}
    expect(first).toEqual({
      title:
        'Троє дітей не гарантують відстрочку від мобілізації: у ТЦК пояснили, коли батька можуть призвати - Судово-юридична газета',
      pubDate: 'Fri, 04 Dec 2026 20:54:00 GMT',
      source: { url: 'https://sud.ua', name: 'Судово-юридична газета' }
    })
    expect(link).toMatch(/^https:\/\/news\.google\.com\/rss\/articles\/CBMi[\w-]+\?oc=5$/)
    expect(description).toContain('<a href="https://news.google.com/rss/articles/')
    expect(items.map((item) => item.source?.url)).toEqual([
      'https://sud.ua',
      'https://firtka.if.ua',
      'https://tsn.ua',
      'https://suspilne.media',
      'https://amp.kiev.politeka.net',
      'https://www.obozrevatel.com'
    ])
  })

  it('decodes the entities and keeps the CDATA sections as they are', () => {
    const [item] = rssItemsOf(
      feedOf(
        '<item><title>Курс &amp; ціни: &#8220;долар&#x201D; &lt;45&gt; &unknown;</title>' +
          '<description><![CDATA[<p>Текст & <b>ціна</b></p>]]> і далі &quot;так&quot;</description>' +
          "<source url='https://example.ua/?a=1&amp;b=2'>Приклад &apos;медіа&apos;</source></item>"
      )
    )

    expect(item).toEqual({
      title: 'Курс & ціни: “долар” <45> &unknown;',
      description: '<p>Текст & <b>ціна</b></p> і далі "так"',
      source: { url: 'https://example.ua/?a=1&b=2', name: "Приклад 'медіа'" }
    })
  })

  it('leaves out the fields an item lacks, a source without its address included', () => {
    expect(rssItemsOf(feedOf('<item><title>Лише заголовок</title><source>Без адреси</source></item>'))).toEqual([
      { title: 'Лише заголовок' }
    ])
  })

  it('reads the elements of the item, not those of another namespace', () => {
    const [item] = rssItemsOf(
      feedOf('<item><media:title>Інший</media:title><title>Свій</title><link>https://example.ua/a</link></item>')
    )
    expect(item).toEqual({ title: 'Свій', link: 'https://example.ua/a' })
  })

  it('reads a feed with no items as none', () => {
    expect(rssItemsOf(feedOf(''))).toEqual([])
  })

  it.each([
    ['a page', fixture('google-news/page.html'), 'it has no <rss> element'],
    ['a feed cut short', fixture('google-news/feed-cut.xml'), 'it ends before its channel does'],
    ['an empty answer', '', 'it has no <rss> element']
  ])('refuses %s', (_case, text, reason) => {
    expect(() => rssItemsOf(text)).toThrow(new NotAFeed(reason))
  })
})

describe('feedItemsOf', () => {
  it('reads an RSS 2.0 feed as rssItemsOf does', () => {
    const feed = fixture('rss/outlet-feed.xml')
    expect(feedItemsOf(feed)).toEqual(rssItemsOf(feed))
  })

  it('reads the entries of an Atom feed into the fields of an item: the alternate link, the time and the summary', () => {
    expect(feedItemsOf(fixture('rss/outlet-feed-atom.xml'))).toEqual([
      {
        title: 'Пенсії & соцвиплати: що зміниться',
        link: 'https://media.example.ua/articles/1',
        pubDate: '2026-12-01T12:00:00Z',
        description: '<p>Пенсійний фонд пояснив</p>'
      },
      {
        title: 'Оновлена новина про ЗСУ',
        link: 'https://media.example.ua/articles/2',
        pubDate: '2026-12-01T14:00:00Z',
        description: '<p>Новий пакет допомоги.</p>'
      }
    ])
  })

  it('leaves out the fields an Atom entry lacks', () => {
    const atom =
      '<feed xmlns="http://www.w3.org/2005/Atom"><entry><link rel="self" href="https://a.ua/x"/></entry></feed>'
    expect(feedItemsOf(atom)).toEqual([{}])
  })

  it.each([
    ['a page', '<!doctype html><html><body>Сторінка</body></html>', 'not a feed: it has no <rss> or <feed> element'],
    [
      'an Atom feed cut short',
      '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Нов',
      'not a feed: it ends before its feed does'
    ]
  ])('refuses %s', (_case, text, message) => {
    expect(() => feedItemsOf(text)).toThrow(new NotAFeed(message.replace('not a feed: ', '')))
  })
})

describe('a feed with comments after its end (I-30)', () => {
  const rss = feedOf('<item><title>Новина</title></item>')
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Новина</title></entry></feed>'
  /** What W3 Total Cache adds after the end of a page it serves. */
  const cache = '\n<!--\nPerformance optimized by W3 Total Cache.\n\nServed from: example.ua\n-->\n'

  it.each([
    ['none', ''],
    ['white space', '\n\n  '],
    ['one comment', cache],
    ['several comments', `<!-- перший -->${cache}<!-- <item><title>Не новина</title></item> -->\n`]
  ])('is read with %s there, RSS and Atom', (_case, tail) => {
    expect(feedItemsOf(rss + tail)).toEqual([{ title: 'Новина' }])
    expect(feedItemsOf(atom + tail)).toEqual([{ title: 'Новина' }])
  })

  it.each([
    ['inside its channel', rss.slice(0, rss.indexOf('</channel>'))],
    ['inside its channel, after a comment', `${rss.slice(0, rss.indexOf('</channel>'))}<!-- x -->`],
    ['inside a comment after its end', `${rss}${cache.slice(0, 30)}`],
    ['before a comment ends that had a whole one before it', `${rss}<!-- x --><!-- cut`],
    ['and ends with the end of a comment that never began', `${rss} -->`]
  ])('is refused when it is cut off %s', (_case, text) => {
    expect(() => rssItemsOf(text)).toThrow(new NotAFeed('it ends before its channel does'))
  })

  it.each([
    ['inside an entry', atom.slice(0, atom.indexOf('</entry>'))],
    ['inside a comment after its end', `${atom}${cache.slice(0, 30)}`]
  ])('is refused when an Atom feed is cut off %s', (_case, text) => {
    expect(() => feedItemsOf(text)).toThrow(new NotAFeed('it ends before its feed does'))
  })
})
