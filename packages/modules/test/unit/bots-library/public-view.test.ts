import { botConfigurationSchema, COVER_COLOR } from '@quaerentor/contracts'
import { publicAddress, publicBotOf, publicText } from '../../../src/bots-library/application/public-view.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { ALLOWED, AUTHOR, fullConfiguration, recordOf, shown } from './marked-record.js'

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
