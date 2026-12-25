import { COVER_COLOR, LIBRARY_KIND, SOURCE_KIND } from '@quaerentor/contracts'
import { copiedBotOf, copiedDraftOf } from '../../../src/bots-library/application/copy-configuration.js'
import { publicBotOf, type PublicBotRecord } from '../../../src/bots-library/application/public-view.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { liveContentOf } from '../../../src/bots-library/application/snapshot-content.js'
import { ALLOWED, recordOf, shown } from './marked-record.js'
import { viewOf } from '../../support/sources-view.js'

/** The places of the stored data that a copy takes: a part of what the public may be shown, and nothing outside it. */
const COPIED = [
  'bot.name',
  'configuration.description',
  'configuration.language',
  'configuration.timeZone',
  'configuration.schedule.times.*',
  'configuration.topics.*.id',
  'configuration.topics.*.name',
  'configuration.topics.*.icon',
  'configuration.topics.*.note',
  'configuration.topics.*.parts.*.id',
  'configuration.topics.*.parts.*.name',
  'configuration.include.*.topicId',
  'configuration.include.*.partId',
  'configuration.include.*.words.*',
  'configuration.include.*.queries.*'
]

const realRecord = (configuration = ownerConfiguration): PublicBotRecord => ({
  id: '00000000-0000-4000-8000-000000000001',
  content: liveContentOf({
    name: 'Space news',
    configuration,
    description: 'What happens above us',
    imageKey: 'bot-images/a.jpg',
    coverImageKey: null,
    coverColor: COVER_COLOR.Teal,
    sources: viewOf()
  }),
  profile: { publishedAt: new Date('2026-12-24T13:14:15Z'), anonymous: false, promoted: false },
  author: { name: 'Ann', avatarKey: null },
  likes: 3,
  lastRunAt: null
})

describe('the bot that a copy of a public bot is made of (task 25.6)', () => {
  it('takes from what the public sees the places that a copy needs, and nothing the public does not see', () => {
    const { record, numbers } = recordOf(false)
    const view = publicBotOf(record)

    const taken = shown(copiedDraftOf(view, []), numbers)

    // The tags are told apart by what they are (below): a marked value is no tag
    expect(taken).toEqual([...COPIED].sort())
    // A copy takes only what the public may be shown: never a value of the places that the list of 25.1 leaves out
    expect([...COPIED, 'configuration.tags.*'].every((place) => ALLOWED.includes(place))).toBe(true)
  })

  it('carries no channel, no key, no template, no author and no picture, whatever the bot has', () => {
    const { record } = recordOf(false)
    const draft = JSON.stringify(copiedDraftOf(publicBotOf(record), []))

    for (const place of [
      'destinations',
      'author',
      'avatar',
      'imageKey',
      'coverImageKey',
      'template',
      'channel',
      'media'
    ]) {
      expect(draft).not.toContain(place === 'destinations' ? 'MARK<<configuration.destinations' : `MARK<<${place}`)
    }
    expect(draft).not.toMatch(/MARK<<(profile|author|sources)/)
  })

  it('makes a valid bot that has no destination, the keyless search of its language, and the plan-safe settings of a new bot', () => {
    const made = copiedBotOf(publicBotOf(realRecord()), [])

    expect(made?.name).toBe('Space news')
    expect(made?.configuration.destinations).toEqual([])
    expect(made?.configuration.sources.sources.map(({ kind }) => kind)).toEqual([SOURCE_KIND.GoogleNewsRss])
    expect(made?.configuration.retention.enabled).toBe(false)
    expect(made?.configuration.topics.every(({ fixedItems }) => fixedItems.length === 0)).toBe(true)
    expect(made?.configuration.topics.map(({ id }) => id)).toEqual(ownerConfiguration.topics.map(({ id }) => id))
    expect(made?.configuration.language).toBe(ownerConfiguration.language)
  })

  it('keeps the tags that are tags still, each once, and drops one that the cleaning altered', () => {
    const configuration = { ...structuredClone(ownerConfiguration), tags: ['news', 'News', 'space', '@handle one'] }

    const made = copiedBotOf(publicBotOf(realRecord(configuration)), [])

    expect(made?.configuration.tags).toEqual(['news', 'space'])
  })

  it('takes the feeds that the library shows over HTTPS, a site once, and no other address', () => {
    const made = copiedBotOf(publicBotOf(realRecord()), [
      { kind: LIBRARY_KIND.Feed, address: 'https://news.example/rss.xml' },
      { kind: LIBRARY_KIND.Feed, address: 'https://www.news.example/other.xml' },
      { kind: LIBRARY_KIND.Feed, address: 'http://plain.example/rss.xml' },
      { kind: LIBRARY_KIND.Feed, address: 'https://[bad' },
      { kind: LIBRARY_KIND.Domain, address: 'sites.example' },
      { kind: LIBRARY_KIND.Outlet, address: 'outlet.example' }
    ])

    const rss = made?.configuration.sources.sources.find(({ kind }) => kind === SOURCE_KIND.Rss)
    expect(rss?.kind === SOURCE_KIND.Rss && rss.feeds).toEqual([
      { domain: 'news.example', url: 'https://news.example/rss.xml' }
    ])
  })

  it('keeps an address that the public view cut to its host as that host, never as a link', () => {
    const configuration = structuredClone(ownerConfiguration)
    const [first] = configuration.include
    if (first === undefined) throw new Error('the fixture has words')
    first.words = ['see https://t.me/ownchannel/12', 'https://news.example/a?key=secret123456789']
    first.queries = ['site:news.example/path?token=abc']

    const made = copiedBotOf(publicBotOf(realRecord(configuration)), [])
    const copied = JSON.stringify(made?.configuration.include[0])

    expect(copied).toContain('t.me')
    expect(copied).toContain('news.example')
    expect(copied).not.toMatch(/ownchannel|secret123456789|token=abc|https?:\/\//)
  })

  it('makes no bot of settings that the cleaning left unusable', () => {
    const configuration = { ...structuredClone(ownerConfiguration), description: '   ' }

    expect(copiedBotOf(publicBotOf(realRecord(configuration)), [])).toBeNull()
  })
})
