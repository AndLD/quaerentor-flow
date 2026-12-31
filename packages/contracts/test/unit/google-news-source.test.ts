import {
  bingMarketOf,
  bingNewsSourceOf,
  BOT_LANGUAGE,
  botSourcesSchema,
  insecureFeedsOf,
  FIRST_SEARCH_BUDGET,
  googleNewsSourceOf,
  SOURCE_KIND
} from '../../src/index.js'

describe('the keyless search of Google News that a new bot and a copy of a public bot start with', () => {
  it.each(Object.values(BOT_LANGUAGE))('is a valid source in the edition of %s, with the first budget', (language) => {
    const source = googleNewsSourceOf(language)

    expect(source).toMatchObject({ kind: SOURCE_KIND.GoogleNewsRss, enabled: true, ...FIRST_SEARCH_BUDGET })
    expect(botSourcesSchema.safeParse({ sources: [source] }).success).toBe(true)
  })

  it('reads the edition that the language names', () => {
    expect(googleNewsSourceOf(BOT_LANGUAGE.Ukrainian)).toMatchObject({ edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' } })
    expect(googleNewsSourceOf(BOT_LANGUAGE.Russian)).toMatchObject({ edition: { hl: 'ru', gl: 'UA', ceid: 'UA:ru' } })
  })

  it.each([
    [BOT_LANGUAGE.French, { hl: 'fr', gl: 'FR', ceid: 'FR:fr' }],
    [BOT_LANGUAGE.German, { hl: 'de', gl: 'DE', ceid: 'DE:de' }],
    [BOT_LANGUAGE.Polish, { hl: 'pl', gl: 'PL', ceid: 'PL:pl' }]
  ])('reads the edition of the country that %s is of (task 26.6)', (language, edition) => {
    expect(googleNewsSourceOf(language)).toMatchObject({ edition })
  })
})

describe('the keyless search of Bing News, which a user switches on (28.6)', () => {
  it.each(Object.values(BOT_LANGUAGE))('is a valid source in the market of %s, with the first budget', (language) => {
    const source = bingNewsSourceOf(language)

    expect(source).toMatchObject({
      id: 'bing-news',
      kind: SOURCE_KIND.BingNewsRss,
      enabled: true,
      ...FIRST_SEARCH_BUDGET
    })
    expect(botSourcesSchema.safeParse({ sources: [source] }).success).toBe(true)
  })

  it.each([
    [BOT_LANGUAGE.Ukrainian, 'uk-UA'],
    [BOT_LANGUAGE.English, 'en-US'],
    // The markets that Bing has, found by a search of each: Russian is of Ukraine, as the edition of Google News is (I-92)
    [BOT_LANGUAGE.Russian, 'ru-UA'],
    [BOT_LANGUAGE.French, 'fr-FR'],
    [BOT_LANGUAGE.German, 'de-DE'],
    [BOT_LANGUAGE.Polish, 'pl-PL']
  ])('reads the market that %s names', (language, market) => {
    expect(bingMarketOf(language)).toBe(market)
    expect(bingNewsSourceOf(language)).toMatchObject({ market, url: 'https://www.bing.com/news/search' })
  })

  it('refuses a market that is not a language and a country, and a field it does not know, and defaults its address', () => {
    const source = { id: 'bing-news', kind: 'bing-news-rss', enabled: false, maxCandidates: 5, searchesPerRun: 1 }

    expect(botSourcesSchema.safeParse({ sources: [{ ...source, market: 'uk' }] }).success).toBe(false)
    expect(botSourcesSchema.safeParse({ sources: [{ ...source, market: 'UK-ua' }] }).success).toBe(false)
    expect(botSourcesSchema.safeParse({ sources: [{ ...source, market: 'uk-UA', edition: {} }] }).success).toBe(false)
    expect(botSourcesSchema.parse({ sources: [{ ...source, market: 'uk-UA' }] }).sources[0]).toMatchObject({
      url: 'https://www.bing.com/news/search'
    })
  })

  it('names an address over plain HTTP as the feeds that no run reads', () => {
    const sources = botSourcesSchema.parse({
      sources: [{ ...bingNewsSourceOf(BOT_LANGUAGE.English), url: 'http://news.example/search' }]
    })
    expect(insecureFeedsOf(sources)).toEqual(['http://news.example/search'])
  })
})
