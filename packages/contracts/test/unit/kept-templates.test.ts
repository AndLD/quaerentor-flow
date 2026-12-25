import { botConfigurationSchema, NETWORK, newChannelTemplate, SOURCE_KIND } from '../../src/index.js'
import { firstTemplateOf, snapshotSettingsOf, withNewDestination } from '../../src/bots/bot-configuration.js'
import { hostOfRequest, secretHostsOf } from '../../src/bots/secrets-of-requests.js'
import { readFileSync } from 'node:fs'

const owner = botConfigurationSchema.parse(
  JSON.parse(readFileSync(new URL('./../fixtures/owner-configuration.json', import.meta.url), 'utf8'))
)
const first = newChannelTemplate('uk')
const author = { ...first, header: { text: 'The author’s', style: 'bold' as const } }
const channel = (id: string, address: string, template = first): (typeof owner.destinations)[number] => ({
  id,
  network: 'telegram',
  channel: address,
  template,
  mode: 'live'
})
const isFirst = (template: unknown): boolean => JSON.stringify(template) === JSON.stringify(first)

describe('the templates that a copy keeps until a channel is connected (I-193)', () => {
  const copy = { ...owner, destinations: [], keptTemplates: [{ network: 'telegram' as const, template: author }] }

  it('gives the first channel of the network the first kept template, and the key goes with the last', () => {
    const added = withNewDestination(copy, channel('a', '@first_channel'), isFirst)

    expect(added.destinations[0]?.template.header.text).toBe('The author’s')
    expect(added).not.toHaveProperty('keptTemplates')
    expect(botConfigurationSchema.safeParse(added).success).toBe(true)
  })

  it('goes in order: the second channel takes the second template, the third a new channel’s', () => {
    const second = { ...author, header: { text: 'Second', style: 'bold' as const } }
    const two = {
      ...copy,
      keptTemplates: [
        { network: 'telegram' as const, template: author },
        { network: 'telegram' as const, template: second }
      ]
    }

    const one = withNewDestination(two, channel('a', '@first_channel'), isFirst)
    const both = withNewDestination(one, channel('b', '@second_channel'), isFirst)
    const third = withNewDestination(both, channel('c', '@third_channel'), isFirst)

    expect(both.destinations.map(({ template }) => template.header.text)).toEqual(['The author’s', 'Second'])
    expect(third.destinations[2]?.template.header.text).toBe(first.header.text)
  })

  it('leaves a template that its user changed, and a network with no kept template, as they are', () => {
    const own = withNewDestination(copy, channel('a', '@first_channel', author), isFirst)
    const digest = withNewDestination(copy, { ...channel('d', 'private-chat'), network: NETWORK.Digest }, isFirst)

    expect(own.keptTemplates).toEqual(copy.keptTemplates)
    expect(digest.keptTemplates).toEqual(copy.keptTemplates)
    expect(digest.destinations[0]?.template).toEqual(first)
  })

  it('has no field of its own in a bot that never had one, and names the first kept template for a test post', () => {
    expect(withNewDestination(owner, channel('z', '@another_channel'), isFirst)).not.toHaveProperty('keptTemplates')
    expect(firstTemplateOf(copy)).toEqual(author)
    expect(firstTemplateOf(owner)).toBeUndefined()
  })
})

describe('the snapshot of the settings (I-193)', () => {
  it('leaves out a private feed and keeps the others, whatever the source', () => {
    const feeds = owner.sources.sources.flatMap((source) => (source.kind === SOURCE_KIND.Rss ? source.feeds : []))
    const [hidden] = feeds
    if (hidden === undefined) throw new Error('the fixture has feeds')

    const settings = snapshotSettingsOf(owner, (url) => url === hidden.url)

    const kept = settings.sources.sources.flatMap((source) => (source.kind === SOURCE_KIND.Rss ? source.feeds : []))
    expect(kept).toHaveLength(feeds.length - 1)
    expect(JSON.stringify(settings)).not.toContain(hidden.url)
    expect(settings.sources.sources).toHaveLength(owner.sources.sources.length)
  })

  it('holds the network of each destination with its template, and no channel', () => {
    const settings = snapshotSettingsOf({ ...owner, destinations: [channel('a', '@secret_channel')] })

    expect(settings.templates).toEqual([{ network: 'telegram', template: first }])
    expect(JSON.stringify(settings)).not.toContain('secret_channel')
  })
})

describe('the hosts that the values of secrets go to (I-193)', () => {
  it('names each secret once with the hosts of the requests that use it, in order', () => {
    const configuration: Parameters<typeof secretHostsOf>[0] = {
      topics: [
        {
          fixedItems: [
            {
              kind: 'api' as const,
              id: 'a',
              requests: [
                { id: 'r1', url: 'https://rates.example/v1/{date:yyyy}', query: { key: '{secret:KEY}' }, headers: {} },
                {
                  id: 'r2',
                  url: 'https://other.example/x',
                  query: {},
                  headers: { 'X-Key': '{secret:KEY}', 'X-Id': '{secret:ID}' }
                },
                { id: 'r3', url: 'https://rates.example/v2', query: {}, body: { token: '{secret:KEY}' }, headers: {} }
              ]
            },
            { kind: 'search' as const }
          ]
        }
      ]
    }

    expect(secretHostsOf(configuration)).toEqual([
      { name: 'KEY', hosts: ['rates.example', 'other.example'] },
      { name: 'ID', hosts: ['other.example'] }
    ])
    expect(hostOfRequest('https://rates.example:8443/a?b=c')).toBe('rates.example:8443')
    expect(hostOfRequest('not an address')).toBeNull()
  })
})
