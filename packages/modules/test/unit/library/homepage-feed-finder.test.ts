import type { FeedSearch } from '../../../src/library/application/feed-finder.js'
import { HomepageFeedFinder } from '../../../src/library/infrastructure/homepage-feed-finder.js'
import { areTitlesIn } from '../../../src/library/infrastructure/feed-language.js'
import { FakeWeb, rssOf } from '../../support/search/fake-web.js'

const SITE = 'https://news.example'
const UKRAINIAN = ['Її новий міст', 'Ґанок і їжа']
const RUSSIAN = ['Новый мост', 'Это объявление']

const pagesOf = (pages: Record<string, string | number>): FakeWeb =>
  new FakeWeb(new Map(Object.entries(pages).map(([path, page]) => [`${SITE}${path}`, page])))
const find = (web: FakeWeb, language: 'uk' | 'en' = 'uk'): Promise<FeedSearch> =>
  new HomepageFeedFinder(web.requests).find('news.example', language)

describe("the search of an outlet's feed on its site", () => {
  it('takes a feed that the homepage names, by an alternate or an ordinary link', async () => {
    const alternate = pagesOf({
      '/': '<link rel="alternate" type="application/rss+xml" href="/feeds/all.xml?lang=uk&amp;full=1"><a href="/comments/feed">c</a>',
      '/feeds/all.xml?lang=uk&full=1': rssOf('news.example', UKRAINIAN)
    })
    expect(await find(alternate)).toEqual({ feedUrl: `${SITE}/feeds/all.xml?lang=uk&full=1` })
    expect(alternate.asked).not.toContain(`${SITE}/comments/feed`)

    const linked = pagesOf({
      '/': `<a href="https://www.news.example/export/rss_news.xml">RSS</a><a href="https://other.example/rss">o</a>`,
      '/export/rss_news.xml': rssOf('news.example', UKRAINIAN)
    })
    expect(await find(linked)).toEqual({ feedUrl: `${SITE}/export/rss_news.xml` })
    expect(linked.asked.some((address) => address.includes('other.example'))).toBe(false)
  })

  it('never asks for a feed over HTTP', async () => {
    const web = pagesOf({
      '/': '<link rel="alternate" type="application/rss+xml" href="http://news.example/plain.xml">'
    })

    expect(await find(web)).toEqual({ missing: 'none' })
    expect(web.asked.some((address) => address.includes('plain.xml'))).toBe(false)
  })

  it('tries the usual paths when the homepage cannot be read, and takes the feed with the most items', async () => {
    const web = pagesOf({
      '/rss': '<html>not a feed</html>',
      '/feed': rssOf('news.example', UKRAINIAN.slice(1)),
      '/rss.xml': rssOf('news.example', UKRAINIAN)
    })

    expect(await find(web)).toEqual({ feedUrl: `${SITE}/rss.xml` })
    expect(web.asked).toHaveLength(8)
  })

  it("prefers a feed in the bot's language: under its Ukrainian name, or in the site's section of the language", async () => {
    const named = pagesOf({
      '/': '<a href="/rss/rus/all">RSS</a>',
      '/rss/rus/all': rssOf('news.example', [...RUSSIAN, 'Ещё']),
      '/rss/ukr/all': rssOf('news.example', UKRAINIAN)
    })
    expect(await find(named)).toEqual({ feedUrl: `${SITE}/rss/ukr/all` })

    const pages = {
      '/rss': rssOf('news.example', [...RUSSIAN, 'Ещё']),
      '/uk/rss': rssOf('news.example', UKRAINIAN),
      '/en/rss': rssOf('news.example', ['The bridge'])
    }
    expect(await find(pagesOf(pages))).toEqual({ feedUrl: `${SITE}/uk/rss` })
    expect(await find(pagesOf(pages), 'en')).toEqual({ feedUrl: `${SITE}/en/rss` })
  })

  it('passes over the links of a page that name no feed or no address, and a section that it asked already', async () => {
    const web = pagesOf({
      '/': [
        '<link rel="alternate" href="/untyped.xml"><link type="application/rss+xml" href="/unrelated.xml">',
        '<link rel="alternate" type="application/atom+xml"><link rel="alternate" type="application/atom+xml" href="http://[bad">',
        '<a name="top">top</a><a href="/about">about</a><a href="/a-long-name-of-an-article-on-rss">article</a>',
        '<a href="/uk/rss">RSS</a><a href="/all/rss">RSS</a><a href="/uk/all/rss">RSS</a>'
      ].join(''),
      '/uk/rss': '<rss><channel><item><link>https://news.example/1</link></item></channel></rss>',
      '/all/rss': rssOf('news.example', [...RUSSIAN, 'Ещё'])
    })

    expect(await find(web)).toEqual({ feedUrl: `${SITE}/all/rss` })
    const paths = web.asked.map((address) => address.slice(SITE.length))
    expect(paths.filter((path) => /untyped|unrelated|about|article/.test(path))).toEqual([])
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('says that the site refused its homepage or an address it names, and not a path only guessed', async () => {
    expect(await find(pagesOf({ '/': 403 }))).toEqual({ missing: 'refused' })
    expect(await find(pagesOf({ '/': '<a href="/my-rss">RSS</a>', '/my-rss': 429 }))).toEqual({ missing: 'refused' })
    expect(await find(pagesOf({ '/rss': 403 }))).toEqual({ missing: 'none' })
  })
})

describe('the language of the titles of a feed', () => {
  it('is told by the letters that only one of the languages has', () => {
    expect([areTitlesIn(UKRAINIAN, 'uk'), areTitlesIn(RUSSIAN, 'uk'), areTitlesIn(['Нова мова'], 'uk')]).toEqual([
      true,
      false,
      false
    ])
    expect([areTitlesIn(['The bridge', '2026'], 'en'), areTitlesIn(UKRAINIAN, 'en')]).toEqual([true, false])
  })
})
