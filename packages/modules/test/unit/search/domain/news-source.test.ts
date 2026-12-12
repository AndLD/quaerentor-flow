import {
  candidatesPerQuery,
  feedSourceIdOf,
  isBlockedDomain,
  searchBudgetOf,
  SourceKind
} from '../../../../src/search/domain/news-source.js'

describe('the sources of the news search', () => {
  it('have a budget of searches, except the outlets’ feeds, which do not search', () => {
    const base = { id: 'x', enabled: true, maxCandidates: 240 }
    expect(searchBudgetOf({ ...base, kind: SourceKind.Tavily, searchesPerRun: 12, domains: [] })).toBe(12)
    expect(searchBudgetOf({ ...base, kind: SourceKind.Rss, feeds: [] })).toBeUndefined()
  })

  it('name an outlet’s feed rss:<domain>', () => {
    expect(feedSourceIdOf('pravda.com.ua')).toBe('rss:pravda.com.ua')
  })

  it('share the cap of candidates evenly by the queries of a run, at least one each', () => {
    expect(candidatesPerQuery(240, 12)).toBe(20)
    expect(candidatesPerQuery(100, 12)).toBe(8)
    expect(candidatesPerQuery(5, 12)).toBe(1)
    expect(candidatesPerQuery(30, 0)).toBe(30)
  })

  it('block a domain, its www form and its subdomains, but not a domain that only ends alike', () => {
    expect(isBlockedDomain('ria.ru', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('WWW.RIA.RU', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('sport.ria.ru', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('aria.ru', ['ria.ru'])).toBe(false)
    expect(isBlockedDomain('ria.ru', [])).toBe(false)
  })
})
