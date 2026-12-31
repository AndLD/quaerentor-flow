import {
  type BotSources,
  botSourcesSchema,
  bingNewsSourceOf,
  googleNewsSourceOf,
  LIBRARY_KIND
} from '@quaerentor/contracts'
import { type StarterEntry, withStarterSet } from '../../src/bots/application/starter-sources.js'

const services = (): BotSources =>
  botSourcesSchema.parse({ sources: [googleNewsSourceOf('uk'), { ...bingNewsSourceOf('uk'), enabled: false }] })

const FEED = LIBRARY_KIND.Feed
const feed = (id: string, address: string): StarterEntry => ({ id, kind: FEED, address })

describe('the starter set given to a new bot (28.9)', () => {
  it('gives nothing for an empty set, and leaves the sources as they were', () => {
    const before = services()

    expect(withStarterSet(before, [])).toEqual({ sources: before, entries: [] })
  })

  it('saves the feeds in a source of feeds that is switched on, and puts every entry in the set, each once', () => {
    const given = withStarterSet(services(), [
      feed('a', 'https://feeds.bbci.co.uk/ukrainian/rss.xml'),
      { id: 'site', kind: LIBRARY_KIND.Outlet, address: 'dw.com' },
      feed('b', 'https://rss.dw.com/rdf/rss-ukr-all'),
      feed('a', 'https://feeds.bbci.co.uk/ukrainian/rss.xml')
    ])

    expect(given.entries).toEqual(['a', 'site', 'b'])
    expect(given.sources.sources.map(({ id }) => id)).toEqual(['google-news', 'bing-news', 'rss'])
    expect(given.sources.sources[2]).toMatchObject({
      kind: 'rss',
      enabled: true,
      feeds: [
        { domain: 'feeds.bbci.co.uk', url: 'https://feeds.bbci.co.uk/ukrainian/rss.xml' },
        { domain: 'rss.dw.com', url: 'https://rss.dw.com/rdf/rss-ukr-all' }
      ]
    })
    expect(botSourcesSchema.safeParse(given.sources).success).toBe(true)
  })

  it('reads one feed a site: the second of a site is left out, and so is its use', () => {
    const given = withStarterSet(services(), [
      feed('a', 'https://www.example.org/uk/rss.xml'),
      feed('b', 'https://example.org/world/rss.xml'),
      feed('c', 'https://other.example/feed')
    ])

    expect(given.entries).toEqual(['a', 'c'])
  })

  it('gives sites alone with no source of feeds, and leaves out a feed whose site has no name', () => {
    const given = withStarterSet(services(), [
      { id: 'domain', kind: LIBRARY_KIND.Domain, address: 'example.org' },
      feed('ip', 'https://127.0.0.1/rss.xml')
    ])

    expect(given.entries).toEqual(['domain'])
    expect(given.sources.sources.map(({ id }) => id)).toEqual(['google-news', 'bing-news'])
  })

  it('gives the source of feeds an id that no source of the bot has', () => {
    const before = botSourcesSchema.parse({
      sources: [{ id: 'rss', kind: 'rss', enabled: false, maxCandidates: 30, feeds: [] }]
    })

    const given = withStarterSet(before, [feed('a', 'https://example.org/rss.xml')])

    expect(given.sources.sources.map(({ id }) => id)).toEqual(['rss', 'rss-2'])
  })
})
