import { COVER_COLOR } from '@quaerentor/contracts'
import { publicAddress } from '../../../src/bots-library/application/public-address.js'
import { publicAuthorName, publicBotOf } from '../../../src/bots-library/application/public-view.js'
import { allowedOf, AUTHOR, fullConfiguration, recordOf, shown } from './marked-record.js'

describe('the public view of a bot (task 25.1)', () => {
  it('shows every place of the settings but the hidden ones, with a named author', () => {
    const { record, numbers, configuration } = recordOf(false)

    expect(shown(publicBotOf(record), numbers)).toEqual([...allowedOf(configuration, numbers), ...AUTHOR].sort())
  })

  it('names no one of an anonymous bot: no name, no avatar, no account', () => {
    const { record, numbers, configuration } = recordOf(true)
    const view = publicBotOf(record)

    expect(shown(view, numbers)).toEqual([...allowedOf(configuration, numbers)].sort())
    expect(view.author).toBeNull()
    expect(JSON.stringify(view)).not.toMatch(/author\.|avatar/)
  })

  it('shows nothing of a bot whose user has no name as a name: an email never takes its place', () => {
    const { record } = recordOf(false)

    expect(publicBotOf({ ...record, author: { name: null, avatarKey: null } }).author).toBeNull()
  })

  it('holds back the channels, the review and the kept templates, whatever else is shown', () => {
    const { record, configuration } = recordOf(false)
    const view = JSON.stringify(publicBotOf(record))

    expect(Object.keys(configuration)).toEqual(
      expect.arrayContaining(['destinations', 'reviewBeforePublishing', 'reviewRules', 'keptTemplates'])
    )
    for (const place of [
      'destinations.0.channel',
      'destinations.0.id',
      'destinations.0.mode',
      'reviewRules',
      'keptTemplates'
    ]) {
      expect(view).not.toContain(`configuration.${place}`)
    }
    expect(view).not.toMatch(/configuration\.destinations\.\d+\.(id|channel|mode)/)
  })

  it('tells no date of a run for a bot that never ran', () => {
    const { record } = recordOf(false)

    expect(publicBotOf({ ...record, lastRunAt: null }).lastRunAt).toBeNull()
  })

  it('gives the cover, the pictures as the paths of the service and the day of the publishing only', () => {
    const { record } = recordOf(false)
    const view = publicBotOf({
      ...record,
      content: { ...record.content, imageKey: 'bot-images/a.jpg', coverImageKey: null }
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

  describe('what a user typed', () => {
    it('is shown as it was typed: no key, email or address in a text is guessed', () => {
      const configuration = fullConfiguration()
      const topics = configuration['topics'] as { name: string }[]
      topics[0] = { ...topics[0], name: 'Mail ann@example.com or see https://news.example/a?key=ABC123 and @someone' }
      const { record } = recordOf(false, configuration)
      const view = publicBotOf({
        ...record,
        content: { ...record.content, settings: { ...record.content.settings, topics: topics as never } }
      })

      expect(view.settings.topics[0]?.name).toBe(
        'Mail ann@example.com or see https://news.example/a?key=ABC123 and @someone'
      )
    })

    it('cleans the name of an author, which is a name and not a text of the bot', () => {
      expect(publicAuthorName('Ann ann@example.com')).toBe('Ann [email]')
      expect(publicAuthorName('Ann')).toBe('Ann')
    })

    it('cuts the address of a source of the library to its place: no userinfo, no query, no fragment', () => {
      expect(publicAddress('https://user:pw@feeds.example/rss/all.xml?key=SECRET#top')).toBe(
        'https://feeds.example/rss/all.xml'
      )
      expect(publicAddress('https://feeds.example/?key=SECRET')).toBe('https://feeds.example')
      expect(publicAddress('example.org')).toBe('example.org')
    })
  })
})
