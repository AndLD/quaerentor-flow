import type { BotLanguage } from '@quaerentor/contracts'
import type { FeedSearch } from '../../../src/library/application/feed-finder.js'
import { HomepageFeedFinder } from '../../../src/library/infrastructure/homepage-feed-finder.js'
import { areTitlesIn } from '../../../src/library/infrastructure/feed-language.js'
import { FakeWeb, rssOf } from '../../support/search/fake-web.js'

const SITE = 'https://news.example'
const UKRAINIAN = ['Її новий міст', 'Ґанок і їжа']
const RUSSIAN = ['Новый мост', 'Это объявление']
const FRENCH = ['Le gouvernement annonce une nouvelle loi pour les familles', 'Les prix des billets dans le pays']
const GERMAN = ['Die Regierung hat ein neues Gesetz beschlossen', 'Der Zug nach Berlin ist nicht gefahren']
const POLISH = ['Rząd ogłosił nowe przepisy dla rodzin', 'Ceny biletów rosną w całej Polsce']
const ENGLISH = ['The government says the new law is for families', 'The prices are up and they will rise']

const pagesOf = (pages: Record<string, string | number>): FakeWeb =>
  new FakeWeb(new Map(Object.entries(pages).map(([path, page]) => [`${SITE}${path}`, page])))
const find = (web: FakeWeb, language: BotLanguage = 'uk'): Promise<FeedSearch> =>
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

  it("prefers a feed in Russian for a Russian bot: under its Russian name, or in the site's Russian section (I-92)", async () => {
    const named = pagesOf({
      '/': '<a href="/rss/ukr/all">RSS</a>',
      '/rss/ukr/all': rssOf('news.example', [...UKRAINIAN, 'Ще']),
      '/rss/rus/all': rssOf('news.example', RUSSIAN)
    })
    expect(await find(named, 'ru')).toEqual({ feedUrl: `${SITE}/rss/rus/all` })

    const pages = {
      '/rss': rssOf('news.example', [...UKRAINIAN, 'Ще']),
      '/ru/rss': rssOf('news.example', RUSSIAN)
    }
    expect(await find(pagesOf(pages), 'ru')).toEqual({ feedUrl: `${SITE}/ru/rss` })
  })

  it.each([
    ['fr', FRENCH, 'Rząd ogłosił nowe przepisy dla rodzin'],
    ['de', GERMAN, 'Le gouvernement annonce une nouvelle loi pour les familles'],
    ['pl', POLISH, 'Die Regierung hat ein neues Gesetz beschlossen']
  ] as const)(
    "prefers a feed in %s for a bot in it: in the site's section of the language, not the English feed that comes first (task 26.6)",
    async (language, own, other) => {
      const pages = {
        '/rss': rssOf('news.example', [...ENGLISH, 'The new bridge is open for all', other]),
        [`/${language}/rss`]: rssOf('news.example', own)
      }
      expect(await find(pagesOf(pages), language)).toEqual({ feedUrl: `${SITE}/${language}/rss` })
    }
  )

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

  it('is told for Russian by the letters that only one of the two has, and not by those both write (I-92)', () => {
    expect([areTitlesIn(RUSSIAN, 'ru'), areTitlesIn(UKRAINIAN, 'ru'), areTitlesIn(['Новая мова'], 'ru')]).toEqual([
      true,
      false,
      false
    ])
    expect(areTitlesIn(['The bridge', '2026'], 'ru')).toBe(false)
  })
})

describe('the language of the titles of a feed in French, German or Polish (task 26.6)', () => {
  const LANGUAGES = { fr: FRENCH, de: GERMAN, pl: POLISH, en: ENGLISH } as const

  it.each(['fr', 'de', 'pl'] as const)(
    'is told by the common words and the letters of the language: %s',
    (language) => {
      for (const [other, titles] of Object.entries(LANGUAGES)) {
        expect(areTitlesIn(titles, language)).toBe(other === language)
      }
      expect(areTitlesIn(UKRAINIAN, language)).toBe(false)
    }
  )

  it.each(['fr', 'de', 'pl'] as const)('does not take the titles with no sign for the language: %s', (language) => {
    expect(areTitlesIn(['Bridge opens in Kyiv', 'Tesla Model Y', '2026'], language)).toBe(false)
  })

  it('leaves the check of an English bot as it was: any Latin title is English', () => {
    expect(areTitlesIn(FRENCH, 'en')).toBe(true)
    expect(areTitlesIn(['Bridge opens in Kyiv'], 'en')).toBe(true)
  })

  it('takes a feed with a few titles of another language and most of its own for the language', () => {
    expect(areTitlesIn([...FRENCH, ...FRENCH, ENGLISH[0] ?? ''], 'fr')).toBe(true)
  })
})
