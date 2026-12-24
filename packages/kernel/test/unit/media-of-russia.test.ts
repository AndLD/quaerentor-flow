import { isBlockedDomain, isOfRussia, OUTLETS_OF_RUSSIA } from '../../src/index.js'

describe('an address of Russia', () => {
  it.each(['ria.ru', 'WWW.Lenta.RU', 'sport.rbc.ru', 'news-front.su', 'example.рф', 'example.xn--p1ai'])(
    'is told by its ending: %s',
    (host) => {
      expect(isOfRussia(host)).toBe(true)
    }
  )

  it.each(['eadaily.com', 'www.rt.com', 'russian.rt.com', 'tass.com', 'ren.tv'])('is told by the list: %s', (host) => {
    expect(isOfRussia(host)).toBe(true)
  })

  it.each(['ukrinform.ua', 'bbc.com', 'rtl.com', 'art.com', 'prufa.ru.com', 'example.com.ua', '127.0.0.1'])(
    'is not another: %s',
    (host) => {
      expect(isOfRussia(host)).toBe(false)
    }
  )

  it('is listed with a fact and a source, never an opinion, each outlet once', () => {
    const domains = OUTLETS_OF_RUSSIA.map(({ domain }) => domain)
    expect(new Set(domains).size).toBe(domains.length)
    for (const { fact, source } of OUTLETS_OF_RUSSIA) {
      expect(fact.length).toBeGreaterThan(0)
      expect(source).toMatch(/^https:\/\//)
    }
  })
})

describe('a whole ending blocked', () => {
  it('covers every address that ends so, and no other', () => {
    expect(isBlockedDomain('ria.ru', ['.ru'])).toBe(true)
    expect(isBlockedDomain('www.sport.ria.ru', ['.ru'])).toBe(true)
    expect(isBlockedDomain('ria.ru.com', ['.ru'])).toBe(false)
    expect(isBlockedDomain('guru', ['.ru'])).toBe(false)
    expect(isBlockedDomain('example.com', ['.ru'])).toBe(false)
  })
})
