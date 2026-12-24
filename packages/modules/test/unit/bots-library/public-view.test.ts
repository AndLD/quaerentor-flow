import { type BotConfiguration, botConfigurationSchema, COVER_COLOR } from '@quaerentor/contracts'
import {
  publicAddress,
  publicBotOf,
  publicText,
  type PublicBotRecord
} from '../../../src/bots-library/application/public-view.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

const MARK = /MARK<<([^>]+)>>/g
const NUMBER_MARK = 7_000_000

/** A copy of the value in which every string says where it stands, and every number is one of its own. */
function marked(value: unknown, path: string, numbers: Map<number, string>): unknown {
  if (typeof value === 'string') return `MARK<<${path}>>`
  if (typeof value === 'number') {
    const mark = NUMBER_MARK + numbers.size
    numbers.set(mark, path)
    return mark
  }
  if (Array.isArray(value)) return value.map((each, index) => marked(each, `${path}.${String(index)}`, numbers))
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, each]) => [key, marked(each, `${path}.${key}`, numbers)])
    )
  }
  return value
}

/** The configuration of the owner's bot with every kind of field that a bot may have: a note, a part, a media, tags. */
function fullConfiguration(): Record<string, unknown> {
  const base = structuredClone(ownerConfiguration) as unknown as Record<string, unknown>
  const topics = base['topics'] as Record<string, unknown>[]
  topics[1] = { ...topics[1], note: 'a note', itemLimit: 5, parts: [{ id: 'part', name: 'a part' }] }
  const destination = (base['destinations'] as { template: Record<string, unknown> }[])[0]
  if (destination === undefined) throw new Error('the fixture has a destination')
  destination.template['media'] = { kind: 'photo', url: 'https://media.example/photo.jpg?key=a' }
  base['tags'] = ['news', 'ukraine']
  return base
}

const normalized = (path: string): string => path.replace(/\.\d+(?=\.|$)/g, '.*')

/** Every place of the stored data whose marked value is in the public view. */
function shown(view: unknown, numbers: ReadonlyMap<number, string>): string[] {
  const text = JSON.stringify(view)
  const found = new Set([...text.matchAll(MARK)].map((match) => normalized(String(match[1]))))
  for (const [mark, path] of numbers) {
    if (new RegExp(`[:,\\[]${String(mark)}[,}\\]]`).test(text)) found.add(normalized(path))
  }
  return [...found].sort()
}

const TEMPLATE_LINES = ['header', 'subheader', 'summary', 'topic', 'topicNote', 'topicPart'] as const
const TEMPLATE = 'configuration.destinations.*.template'

/**
 * Everything that may be shown of a bot, as the places of the stored data it comes from: the list that the task names (the name, the tags,
 * the description, the language, what the bot gathers with its topics, words and queries, its schedule, its templates and the sources that
 * are not private), and nothing else. A field added to the settings later is not here, and this test fails if the view shows it.
 */
const ALLOWED = [
  'bot.name',
  'profile.description',
  'profile.imageKey',
  'profile.coverImageKey',
  'configuration.tags.*',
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
  'configuration.include.*.queries.*',
  ...TEMPLATE_LINES.flatMap((line) => [`${TEMPLATE}.${line}.text`, `${TEMPLATE}.${line}.style`]),
  ...['text', 'style', 'linked', 'emoji'].map((field) => `${TEMPLATE}.item.${field}`),
  ...['text', 'style', 'prompt', 'fallback', 'maxLength'].map((field) => `${TEMPLATE}.footer.*.${field}`),
  `${TEMPLATE}.media.kind`,
  'sources.*.kind',
  'sources.*.address',
  'sources.*.name'
]
const AUTHOR = ['author.avatarKey', 'author.name']

function recordOf(
  anonymous: boolean,
  configuration: Record<string, unknown> = fullConfiguration()
): { record: PublicBotRecord; numbers: Map<number, string> } {
  const numbers = new Map<number, string>()
  const place = (name: string): string => `MARK<<${name}>>`
  const record = {
    id: '00000000-0000-4000-8000-000000000001',
    name: place('bot.name'),
    configuration: marked(configuration, 'configuration', numbers) as BotConfiguration,
    profile: {
      description: place('profile.description'),
      imageKey: place('profile.imageKey'),
      coverImageKey: place('profile.coverImageKey'),
      coverColor: COVER_COLOR.Teal,
      publishedAt: new Date('2026-12-24T13:14:15Z'),
      anonymous,
      promoted: true
    },
    author: { name: place('author.name'), avatarKey: place('author.avatarKey') },
    likes: 3,
    lastRunAt: new Date('2026-12-23T08:30:00Z'),
    sources: [0, 1].map((index) => ({
      kind: place(`sources.${String(index)}.kind`),
      address: place(`sources.${String(index)}.address`),
      name: place(`sources.${String(index)}.name`)
    }))
  } as unknown as PublicBotRecord
  return { record, numbers }
}

describe('the public view of a bot (task 25.1)', () => {
  it('shows what is on the list of what may be shown, and nothing else, with a named author', () => {
    const { record, numbers } = recordOf(false)

    expect(shown(publicBotOf(record), numbers)).toEqual([...ALLOWED, ...AUTHOR].sort())
  })

  it('names no one of an anonymous bot: no name, no avatar, no account', () => {
    const { record, numbers } = recordOf(true)
    const view = publicBotOf(record)

    expect(shown(view, numbers)).toEqual([...ALLOWED].sort())
    expect(view.author).toBeNull()
    expect(JSON.stringify(view)).not.toMatch(/author\.|avatar/)
  })

  it('shows nothing of a bot whose user has no name as a name: an email never takes its place', () => {
    const { record } = recordOf(false)

    expect(publicBotOf({ ...record, author: { name: null, avatarKey: null } }).author).toBeNull()
  })

  it('holds back every field that the settings have and the list does not name', () => {
    const { record } = recordOf(false)
    const stored = JSON.stringify(record.configuration)
    const hidden = [
      'exclude',
      'languageNotes',
      'lookBackHours',
      'itemLimit',
      'retention',
      'reviewBeforePublishing',
      'reviewRules'
    ]

    expect(Object.keys(record.configuration)).toEqual(
      expect.arrayContaining([...hidden, 'sources', 'destinations', 'topics'])
    )
    const view = JSON.stringify(publicBotOf(record))
    for (const field of hidden) expect(view).not.toContain(`configuration.${field}`)
    for (const marker of ['channel', 'fixedItems', 'headers', 'secretHeaders', 'requests', 'url', 'mode']) {
      expect(stored).toContain(marker)
      expect(view).not.toMatch(new RegExp(`configuration\\.[^"]*\\.${marker}(\\.|>)`))
    }
  })

  it('has a decision for every field of the settings: a field that is added later is hidden until someone puts it on the list', () => {
    const onTheList = ['tags', 'description', 'language', 'timeZone', 'topics', 'include', 'schedule', 'destinations']
    const hidden = [
      'exclude',
      'languageNotes',
      'sources',
      'lookBackHours',
      'itemLimit',
      'retention',
      'reviewBeforePublishing',
      'reviewRules'
    ]

    // A new field of the settings fails this until it is named in one of the two lists, and the test above fails if the list lets it out
    expect(Object.keys(botConfigurationSchema.shape).sort()).toEqual([...onTheList, ...hidden].sort())
  })

  it('tells no date of a run for a bot that never ran', () => {
    const { record } = recordOf(false)

    expect(publicBotOf({ ...record, lastRunAt: null }).lastRunAt).toBeNull()
  })

  it('gives the cover, the pictures as the paths of the service and the day of the publishing only', () => {
    const { record } = recordOf(false)
    const view = publicBotOf({
      ...record,
      profile: { ...record.profile, imageKey: 'bot-images/a.jpg', coverImageKey: null }
    })

    expect(view).toMatchObject({
      image: '/api/files/bot-images/a.jpg',
      coverImage: null,
      coverColor: COVER_COLOR.Teal,
      publishedAt: '2026-12-24T00:00:00.000Z',
      lastRunAt: '2026-12-23T00:00:00.000Z',
      likes: 3,
      promoted: true
    })
  })

  describe('what a user typed that may hold a key in an address', () => {
    it.each([
      ['https://news.example/feed?key=SECRET#part', 'news.example'],
      ['ftp://user:pass@files.example/x', 'files.example'],
      ['https://www.example.org/a/KEY/b', 'example.org'],
      ['www.example.com/path?token=1', 'example.com'],
      ['t.me/mychannel', 't.me'],
      ['telegram.dog/mychannel', 't.me'],
      ['https://mychannel.t.me/5', 't.me'],
      ['tg:resolve?domain=mychannel', 't.me'],
      ['api.example.com/feed?api_key=SECRET', 'api.example.com'],
      ['//api.example.com/a?key=SECRET', 'api.example.com'],
      ['_https://example.com/s?k=SECRET', '_example.com'],
      ['https://example.com/a?q=<b>&key=SECRET', 'example.com'],
      ['https://api.telegram.org/bot123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/send', 'api.telegram.org']
    ])('cuts an address in a text to its host: %s', (address, host) => {
      const cleaned = publicText(`read ${address} today`)

      expect(cleaned).toBe(`read ${host} today`)
    })

    it('cleans the name of a channel, an email and the keys of other providers', () => {
      expect(publicText('join @mychannel now')).toBe('join [handle] now')
      expect(publicText('write to ann@example.com')).toBe('write to [email]')
      for (const key of [
        'sk-proj-abcdefghijklmnop1234',
        'ghp_abcdefghijklmnopqrstuv',
        'AKIAABCDEFGHIJKLMNOP',
        'Bearer abcdefgh12345',
        'token=abc123'
      ]) {
        expect(publicText(`use ${key} here`)).not.toMatch(/abc|AKIA|sk-|ghp_/)
      }
    })

    it('cleans what has the form of a key where it stands, and leaves plain words alone', () => {
      expect(publicText('a key AIzaSyA1234567890abcdefghijklmnopqrstuv in a query')).toContain('[redacted]')
      expect(publicText('курс долара site:bank.gov.ua')).toBe('курс долара site:bank.gov.ua')
    })

    it('cuts the address of a source to its place: no userinfo, no query, no fragment', () => {
      expect(publicAddress('https://user:pw@feeds.example/rss/all.xml?key=SECRET#top')).toBe(
        'https://feeds.example/rss/all.xml'
      )
      expect(publicAddress('https://feeds.example/?key=SECRET')).toBe('https://feeds.example')
      expect(publicAddress('example.org')).toBe('example.org')
    })

    it('shows it so in the view: a template that links the own channel, a query with a key', () => {
      const configuration = fullConfiguration()
      const topics = configuration['topics'] as { name: string }[]
      topics[0] = { ...topics[0], name: 'Join https://t.me/secretchannel?start=KEY now' }
      const { record } = recordOf(false, configuration)
      const view = publicBotOf({
        ...record,
        configuration: { ...ownerConfiguration, topics: topics as never }
      })

      expect(JSON.stringify(view)).not.toMatch(/secretchannel|KEY/)
    })
  })
})
