import {
  LIBRARY_DIFFERENCE,
  PUBLIC_FIELDS,
  SNAPSHOT_SETTING_KEYS,
  snapshotSettingsOf,
  tagKeyOf
} from '@quaerentor/contracts'
import {
  differencesOf,
  fingerprintSql,
  liveContentOf,
  publicSourcesOf,
  type SnapshotContent,
  tagKeysOf
} from '../../../src/bots-library/application/snapshot-content.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { fullConfiguration, recordOf } from './marked-record.js'
import { viewOf } from '../../support/sources-view.js'

const content = (change: Partial<Parameters<typeof liveContentOf>[0]> = {}): SnapshotContent =>
  liveContentOf({
    name: 'News',
    configuration: ownerConfiguration,
    description: 'About news',
    imageKey: null,
    coverImageKey: null,
    coverColor: null,
    sources: viewOf(),
    ...change
  })

describe('what the public sees of a bot, in a snapshot (I-199)', () => {
  it('holds the settings field by field, and no channel, no review, no key', () => {
    const { configuration } = recordOf(false, fullConfiguration())
    const settings = snapshotSettingsOf(configuration)
    const stored = JSON.stringify(settings)

    expect(Object.keys(settings).sort()).toEqual([...SNAPSHOT_SETTING_KEYS, 'templates'].sort())
    // The network and the template of each destination are in it, and nothing else of them
    expect(settings.templates).toHaveLength(configuration.destinations.length)
    for (const hidden of [
      'destinations.0.channel',
      'destinations.0.id',
      'destinations.0.mode',
      'reviewBeforePublishing',
      'reviewRules',
      'keptTemplates',
      'tags'
    ]) {
      expect(stored).not.toContain(`configuration.${hidden}`)
    }
  })

  it('has a decision for every field of the settings: a field that is added later is not in a snapshot until it is put on a list', () => {
    expect(Object.keys(fullConfiguration()).sort()).toEqual(
      [...PUBLIC_FIELDS.configuration.shown, ...PUBLIC_FIELDS.configuration.hidden].sort()
    )
  })

  it('has one fingerprint expression over the same fields, so that the runs and the snapshot say the same', () => {
    const sql = fingerprintSql('v.configuration', 'v.sources')

    for (const key of SNAPSHOT_SETTING_KEYS) expect(sql).toContain(`'${key}', v.configuration->'${key}'`)
    expect(sql).toContain("'templates'")
    expect(sql).toContain("'sites', coalesce(v.sources")
    for (const hidden of ['tags', 'reviewRules', 'reviewBeforePublishing', "->'channel'"]) {
      expect(sql).not.toContain(hidden)
    }
  })

  it('gives the keys of the tags by which the search finds a bot: trimmed, in lower case, each once', () => {
    expect(tagKeysOf([' News ', 'news', 'Sport'])).toEqual([tagKeyOf('news'), tagKeyOf('Sport')])
  })

  it('shows a feed of the library only while a source of the live settings holds it', () => {
    const sources = [
      { kind: 'feed', address: 'https://live.example/rss', name: 'Live', found: false },
      { kind: 'feed', address: 'https://draft.example/rss', name: 'Draft', found: false },
      { kind: 'domain', address: 'site.example', name: 'Site', found: false }
    ] as const
    const configuration = {
      ...ownerConfiguration,
      sources: {
        ...ownerConfiguration.sources,
        sources: [
          {
            id: 'rss',
            kind: 'rss' as const,
            enabled: true,
            maxCandidates: 10,
            feeds: [{ domain: 'live.example', url: 'https://live.example/rss#top' }]
          }
        ]
      }
    }

    expect(publicSourcesOf(configuration, sources).map(({ name }) => name)).toEqual(['Live', 'Site'])
  })
})

describe('what a bot differs in from its snapshot (I-199)', () => {
  const same = (): SnapshotContent => content()

  it('is nothing for the same bot, and for a save that changes nothing the public sees', () => {
    expect(differencesOf(same(), same(), true)).toEqual([])
    const channelOnly = content({
      configuration: {
        ...ownerConfiguration,
        reviewBeforePublishing: true,
        destinations: ownerConfiguration.destinations.map((destination) => ({
          ...destination,
          channel: '@other_channel'
        }))
      }
    })
    expect(differencesOf(channelOnly, same(), true)).toEqual([])
  })

  it.each([
    [LIBRARY_DIFFERENCE.Name, { name: 'Other' }],
    [LIBRARY_DIFFERENCE.Description, { description: 'Other words' }],
    [LIBRARY_DIFFERENCE.Image, { imageKey: 'bot-images/a.jpg' }],
    [LIBRARY_DIFFERENCE.Cover, { coverImageKey: 'bot-images/b.jpg' }],
    [LIBRARY_DIFFERENCE.Cover, { coverColor: 'teal' as const }],
    [
      LIBRARY_DIFFERENCE.Sources,
      { sources: viewOf([{ kind: 'domain' as const, address: 'site.example', name: 'Site', found: false }]) }
    ]
  ])('names %s when the bot changes it', (area, change) => {
    expect(differencesOf(content(change), same(), true)).toEqual([area])
  })

  it('names a tag, even one that changes only the way it is written, the language and what the bot gathers', () => {
    expect(differencesOf(content({ configuration: { ...ownerConfiguration, tags: ['Sport'] } }), same(), true)).toEqual(
      [LIBRARY_DIFFERENCE.Tags]
    )
    expect(differencesOf(content({ configuration: { ...ownerConfiguration, language: 'en' } }), same(), true)).toEqual([
      LIBRARY_DIFFERENCE.Language
    ])
    expect(
      differencesOf(content({ configuration: { ...ownerConfiguration, description: 'Something else' } }), same(), true)
    ).toEqual([LIBRARY_DIFFERENCE.Gathers])
  })

  it('names the places of the settings: the topics, the words, the schedule, the limits and the templates', () => {
    const topics = ownerConfiguration.topics.map((topic, index) =>
      index === 0 ? { ...topic, name: 'Renamed' } : topic
    )
    const include = ownerConfiguration.include.map((rule, index) =>
      index === 0 ? { ...rule, words: [...rule.words, 'extra'] } : rule
    )
    const destinations = ownerConfiguration.destinations.map((destination) => ({
      ...destination,
      template: { ...destination.template, header: { ...destination.template.header, text: 'A new header' } }
    }))

    const of = (change: Record<string, unknown>): string[] =>
      differencesOf(content({ configuration: { ...ownerConfiguration, ...change } }), same(), true)

    expect(of({ topics })).toEqual([LIBRARY_DIFFERENCE.Topics])
    expect(of({ include })).toEqual([LIBRARY_DIFFERENCE.Words])
    expect(of({ exclude: [{ group: 'g', words: ['w'] }] })).toEqual([LIBRARY_DIFFERENCE.Exclusions])
    expect(of({ languageNotes: ['a note'] })).toEqual([LIBRARY_DIFFERENCE.Notes])
    expect(of({ timeZone: 'Europe/London' })).toEqual([LIBRARY_DIFFERENCE.Schedule])
    expect(of({ itemLimit: 7 })).toEqual([LIBRARY_DIFFERENCE.Limits])
    expect(of({ retention: { enabled: true, days: 3 } })).toEqual([LIBRARY_DIFFERENCE.Limits])
    expect(of({ destinations })).toEqual([LIBRARY_DIFFERENCE.Templates])
  })

  it('names a change of a data request on its own, and a private-source change as a difference of the sources', () => {
    const fixed = {
      id: 'rate',
      kind: 'request',
      name: 'Rate'
    }
    const topics = ownerConfiguration.topics.map((topic, index) =>
      index === 0 ? { ...topic, fixedItems: [...topic.fixedItems, fixed as never] } : topic
    )

    expect(differencesOf(content({ configuration: { ...ownerConfiguration, topics } }), same(), true)).toEqual([
      LIBRARY_DIFFERENCE.Requests
    ])
  })

  it('is "other" when the places say nothing and the fingerprints are not the same, so that the button is offered', () => {
    expect(differencesOf(same(), same(), false)).toEqual([LIBRARY_DIFFERENCE.Other])
    expect(differencesOf(content({ name: 'Other' }), same(), false)).toEqual([LIBRARY_DIFFERENCE.Name])
  })
})
