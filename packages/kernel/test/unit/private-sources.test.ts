import {
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  normalizedAddress,
  isHidden,
  keptOf,
  type SourceUse
} from '../../src/index.js'

const use = (
  kind: SourceUse['entry']['kind'],
  address: string,
  change: Partial<Pick<SourceUse, 'found' | 'private'>> & { visibility?: SourceUse['entry']['visibility'] } = {}
): SourceUse => ({
  entry: { kind, address, visibility: change.visibility ?? LIBRARY_VISIBILITY.Approved },
  found: change.found ?? false,
  private: change.private ?? false
})

describe('what a bot’s user keeps from the public', () => {
  const feed = 'https://news.example/rss'

  it('keeps a use by its own mark and by a private entry', () => {
    const marked = use(LIBRARY_KIND.Outlet, 'a.example', { private: true })
    const entry = use(LIBRARY_KIND.Outlet, 'b.example', { visibility: LIBRARY_VISIBILITY.Private })
    const open = use(LIBRARY_KIND.Outlet, 'c.example')
    const kept = keptOf([marked, entry, open])

    expect([marked, entry, open].map((each) => isHidden(each, kept))).toEqual([true, true, false])
  })

  it('lets private win over another use of the same address', () => {
    const twin = use(LIBRARY_KIND.Feed, feed)
    const kept = keptOf([use(LIBRARY_KIND.Feed, feed, { private: true }), twin])

    expect(isHidden(twin, kept)).toBe(true)
  })

  it('keeps a site that the runs found on the site of a private feed with the feed, and no other', () => {
    const onFeedSite = use(LIBRARY_KIND.Outlet, 'news.example', { found: true })
    const chosen = use(LIBRARY_KIND.Outlet, 'news.example')
    const elsewhere = use(LIBRARY_KIND.Outlet, 'other.example', { found: true })
    const kept = keptOf([use(LIBRARY_KIND.Feed, feed, { private: true }), onFeedSite, chosen, elsewhere])

    expect([onFeedSite, chosen, elsewhere].map((each) => isHidden(each, kept))).toEqual([true, false, false])
  })

  it('reads no site from a feed that cannot be read', () => {
    const kept = keptOf([use(LIBRARY_KIND.Feed, 'not an address', { private: true })])

    expect([...kept.feedSites]).toEqual([])
    expect([...kept.feeds]).toEqual(['not an address'])
  })
})

describe('the form of an address that two entries share', () => {
  it('lowers the host, drops www and the fragment of a feed, and asks HTTPS of it', () => {
    expect(normalizedAddress(LIBRARY_KIND.Feed, 'https://WWW.News.example/rss#top')).toBe('https://news.example/rss')
    expect(normalizedAddress(LIBRARY_KIND.Feed, 'http://news.example/rss')).toBeUndefined()
  })

  it('gives the host alone for a site, with or without a scheme, and nothing for a name with no dot', () => {
    expect(normalizedAddress(LIBRARY_KIND.Outlet, 'https://www.A.example/path')).toBe('a.example')
    expect(normalizedAddress(LIBRARY_KIND.Domain, 'a.example')).toBe('a.example')
    expect(normalizedAddress(LIBRARY_KIND.Domain, 'localhost')).toBeUndefined()
  })
})
