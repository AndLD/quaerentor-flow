import {
  COVER_COLOR,
  DESTINATION_MODE,
  LIBRARY_KIND,
  NETWORK,
  SOURCE_KIND,
  type BotConfiguration
} from '@quaerentor/contracts'
import { normalizedAddress } from '../../../src/library/index.js'
import { copiedBotOf, copiedDraftOf } from '../../../src/bots-library/application/copy-configuration.js'
import { publicBotOf, type PublicBotRecord } from '../../../src/bots-library/application/public-view.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { liveContentOf } from '../../../src/bots-library/application/snapshot-content.js'
import { allowedOf, recordOf, shown } from './marked-record.js'
import { viewOf } from '../../support/sources-view.js'

const realRecord = (configuration: BotConfiguration = ownerConfiguration, sources = viewOf()): PublicBotRecord => ({
  id: '00000000-0000-4000-8000-000000000001',
  content: liveContentOf({
    name: 'Space news',
    configuration,
    description: 'What happens above us',
    imageKey: 'bot-images/a.jpg',
    coverImageKey: null,
    coverColor: COVER_COLOR.Teal,
    sources
  }),
  profile: { publishedAt: new Date('2026-12-24T13:14:15Z'), anonymous: false, promoted: false },
  author: { name: 'Ann', avatarKey: null },
  likes: 3,
  lastRunAt: null
})

const withTemplateText = (configuration: BotConfiguration, header: string): BotConfiguration => {
  const copy = structuredClone(configuration)
  const [first] = copy.destinations
  if (first === undefined) throw new Error('the fixture has a destination')
  first.template.header.text = header
  return copy
}

describe('the bot that a copy of a public bot is made of (task 25.6, I-193)', () => {
  it('takes what the public sees, place by place, and nothing that the public does not see', () => {
    const { record, numbers, configuration } = recordOf(false)

    const taken = shown(copiedDraftOf(publicBotOf(record)), numbers)

    // The marked tags are no tags, and the library's sources are attached, not copied
    const wanted = allowedOf(configuration, numbers).filter(
      (place) => !/^(profile\.|sources\.|configuration\.tags\.)/.test(place)
    )
    expect([...new Set(wanted)].sort()).toEqual(taken)
  })

  it('carries no channel, no key, no review, no author and no picture, whatever the bot has', () => {
    const { record } = recordOf(false)
    const draft = JSON.stringify(copiedDraftOf(publicBotOf(record)))

    for (const place of ['channel', 'author', 'avatar', 'imageKey', 'coverImageKey', 'reviewRules', 'keptTemplates']) {
      expect(draft).not.toContain(`MARK<<${place}`)
    }
    expect(draft).not.toMatch(/MARK<<(profile|author|configuration\.destinations\.\d+\.(id|channel|mode))/)
    expect(draft).not.toMatch(/MARK<<configuration\.(reviewRules|reviewBeforePublishing)/)
  })

  it('makes a valid paused-style bot with the whole configuration of the page and no destination but the digest', () => {
    const made = copiedBotOf(publicBotOf(realRecord()))

    expect(made?.name).toBe('Space news')
    expect(made?.configuration.destinations).toEqual([])
    expect(made?.configuration.reviewBeforePublishing).toBe(false)
    expect(made?.configuration.topics).toEqual(ownerConfiguration.topics)
    expect(made?.configuration.include).toEqual(ownerConfiguration.include)
    expect(made?.configuration.exclude).toEqual(ownerConfiguration.exclude)
    expect(made?.configuration.languageNotes).toEqual(ownerConfiguration.languageNotes)
    expect(made?.configuration.sources).toEqual(ownerConfiguration.sources)
    expect(made?.configuration.lookBackHours).toBe(ownerConfiguration.lookBackHours)
    expect(made?.configuration.itemLimit).toBe(ownerConfiguration.itemLimit)
    expect(made?.configuration.retention).toEqual(ownerConfiguration.retention)
    expect(made?.configuration.language).toBe(ownerConfiguration.language)
  })

  it("starts a copy with its checkbox of new sources on, whatever its author's was, and the public page shows the author's own (28.8)", () => {
    const off = structuredClone(ownerConfiguration)
    off.sources.outlets.addByItself = false
    const view = publicBotOf(realRecord(off))

    expect(view.settings.searchSources.outlets.addByItself).toBe(false)
    const made = copiedBotOf(view)
    expect(made?.configuration.sources.outlets.addByItself).toBe(true)
    expect(made?.configuration.sources.outlets).toEqual({ ...off.sources.outlets, addByItself: true })
  })

  it('keeps the template of each channel until a channel is connected, in order, and the digest as it is', () => {
    const configuration = structuredClone(ownerConfiguration)
    const [channel] = configuration.destinations
    if (channel === undefined) throw new Error('the fixture has a destination')
    configuration.destinations = [
      channel,
      {
        ...channel,
        id: 'second',
        channel: '@second_channel',
        template: { ...channel.template, header: { text: 'Second', style: 'bold' } }
      },
      {
        id: 'digest-1',
        network: NETWORK.Digest,
        channel: 'private-chat',
        template: channel.template,
        mode: DESTINATION_MODE.Test
      }
    ]

    const made = copiedBotOf(publicBotOf(realRecord(configuration)))

    expect(made?.configuration.keptTemplates?.map(({ template }) => template.header.text)).toEqual([
      channel.template.header.text,
      'Second'
    ])
    expect(made?.configuration.destinations).toEqual([
      {
        id: 'digest',
        network: NETWORK.Digest,
        channel: 'private-chat',
        template: channel.template,
        mode: DESTINATION_MODE.Live
      }
    ])
  })

  it('has no kept template for a bot with no channel, since 0.2.7 refuses a field it does not know', () => {
    const configuration = { ...structuredClone(ownerConfiguration), destinations: [] }

    const made = copiedBotOf(publicBotOf(realRecord(configuration)))

    expect(made?.configuration).not.toHaveProperty('keptTemplates')
  })

  it('takes the bot own channels out of every text by their exact names, and guesses nothing else', () => {
    const header =
      'Join @owner_channel or t.me/owner_channel/12, https://t.me/Owner_Channel and tg://resolve?domain=owner_channel; mail ann@example.com, @other_one https://news.example/a?key=ABC'
    const configuration = withTemplateText(ownerConfiguration, header)

    const made = copiedBotOf(publicBotOf(realRecord(configuration)))

    expect(made?.configuration.keptTemplates?.[0]?.template.header.text).toBe(
      'Join [channel] or [channel], [channel] and [channel]; mail ann@example.com, @other_one https://news.example/a?key=ABC'
    )
  })

  it('takes the id of a private channel out, in the id and in the links that hold it', () => {
    const configuration = structuredClone(ownerConfiguration)
    const [channel] = configuration.destinations
    if (channel === undefined) throw new Error('the fixture has a destination')
    channel.channel = '-1001234567890/42'
    channel.template.header.text = 'ids -1001234567890 and https://t.me/c/1234567890/17 and 1234567890'

    const made = copiedBotOf(publicBotOf(realRecord(configuration)))

    expect(made?.configuration.keptTemplates?.[0]?.template.header.text).toBe(
      'ids [channel] and [channel] and 1234567890'
    )
  })

  it('keeps the variables of the secrets as names, and the public view tells the host of each', () => {
    const configuration = structuredClone(ownerConfiguration)
    const item = configuration.topics.flatMap(({ fixedItems }) => fixedItems).find(({ kind }) => kind === 'api')
    if (item?.kind !== 'api') throw new Error('the fixture has a data request')
    const [request] = item.requests
    if (request === undefined) throw new Error('the fixture has a request')
    request.headers = { 'X-Key': '{secret:RATES_KEY}' }

    const view = publicBotOf(realRecord(configuration))
    const made = copiedBotOf(view)

    expect(view.settings.secrets).toEqual([{ name: 'RATES_KEY', hosts: [new URL(request.url).host] }])
    expect(JSON.stringify(made?.configuration)).toContain('{secret:RATES_KEY}')
  })

  it('leaves out a feed whose use is private, and no other', () => {
    const feeds = ownerConfiguration.sources.sources.flatMap((source) =>
      source.kind === SOURCE_KIND.Rss ? source.feeds : []
    )
    const [first, second] = feeds
    if (first === undefined || second === undefined) throw new Error('the fixture has feeds')

    const privateAddress = normalizedAddress(LIBRARY_KIND.Feed, first.url) ?? first.url
    const made = copiedBotOf(publicBotOf(realRecord(ownerConfiguration, viewOf([], [privateAddress]))))

    const kept = made?.configuration.sources.sources.flatMap((source) =>
      source.kind === SOURCE_KIND.Rss ? source.feeds : []
    )
    expect(kept?.map(({ url }) => url)).not.toContain(first.url)
    expect(kept?.map(({ url }) => url)).toContain(second.url)
    expect(JSON.stringify(publicBotOf(realRecord(ownerConfiguration, viewOf([], [privateAddress]))))).not.toContain(
      first.url
    )
  })

  it('keeps the tags that are tags still, each once', () => {
    const configuration = { ...structuredClone(ownerConfiguration), tags: ['news', 'News', 'space'] }

    const made = copiedBotOf(publicBotOf(realRecord(configuration)))

    expect(made?.configuration.tags).toEqual(['news', 'space'])
  })

  it('makes no bot of settings that are not valid', () => {
    const configuration = { ...structuredClone(ownerConfiguration), description: '   ' }

    expect(copiedBotOf(publicBotOf(realRecord(configuration)))).toBeNull()
  })
})
