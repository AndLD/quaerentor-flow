import { readFileSync } from 'node:fs'
import {
  botConfigurationSchema,
  CHANGE_KIND,
  type BotConfiguration,
  configurationChanges,
  draftOverLive,
  type FixedItem,
  fixedItemSchema,
  saveDraftSchema,
  SOURCE_KIND
} from '../../src/index.js'

const live: BotConfiguration = botConfigurationSchema.parse(
  JSON.parse(readFileSync(new URL('../fixtures/owner-configuration.json', import.meta.url), 'utf8'))
)
const [main] = live.destinations
if (main === undefined) throw new Error('the configuration has a destination')
const [firstTopic] = live.topics
if (firstTopic === undefined) throw new Error('the configuration has a topic')

describe('the changes between two settings of a bot', () => {
  it('are none for the same settings, whatever the order of the keys', () => {
    expect(configurationChanges(live, live)).toEqual([])
    expect(configurationChanges(live, botConfigurationSchema.parse(JSON.parse(JSON.stringify(live))))).toEqual([])
  })

  it('tell a topic added, a schedule changed and a retention switched on, each in one line', () => {
    const changed: BotConfiguration = {
      ...live,
      topics: [...live.topics, { id: 'trains', name: 'Trains', parts: [], fixedItems: [] }],
      include: [...live.include, { topicId: 'trains', words: ['train'], queries: ['trains news'] }],
      schedule: { times: ['18:00', '08:00'] },
      retention: { enabled: true, days: 30 }
    }

    expect(configurationChanges(live, changed)).toEqual([
      { kind: CHANGE_KIND.TopicAdded, subject: 'Trains' },
      { kind: CHANGE_KIND.Schedule, from: '07:00, 16:00', to: '08:00, 18:00' },
      { kind: CHANGE_KIND.Retention, from: 'off', to: '30' }
    ])
    expect(configurationChanges(changed, live)).toEqual([
      { kind: CHANGE_KIND.TopicRemoved, subject: 'Trains' },
      { kind: CHANGE_KIND.Schedule, from: '08:00, 18:00', to: '07:00, 16:00' },
      { kind: CHANGE_KIND.Retention, from: '30', to: 'off' }
    ])
  })

  it('tell the words of a topic, a topic renamed, the language, the limits and the review', () => {
    const [include] = live.include
    if (include === undefined) throw new Error('the configuration has words')
    const changed: BotConfiguration = {
      ...live,
      language: live.language === 'uk' ? 'en' : 'uk',
      topics: live.topics.map((topic) => (topic === firstTopic ? { ...topic, name: 'Renamed' } : topic)),
      include: live.include.map((words) => (words === include ? { ...words, words: [...words.words, 'more'] } : words)),
      lookBackHours: 12,
      itemLimit: 10,
      reviewBeforePublishing: !live.reviewBeforePublishing
    }

    const kinds = configurationChanges(live, changed).map(({ kind }) => kind)

    expect(kinds).toEqual([
      CHANGE_KIND.TopicRenamed,
      CHANGE_KIND.WordsChanged,
      CHANGE_KIND.Language,
      CHANGE_KIND.LookBack,
      CHANGE_KIND.ItemLimit,
      CHANGE_KIND.Review
    ])
  })

  it('tell the limit of a topic by itself, not as a change of the topic (I-189)', () => {
    const topic = live.topics[0]
    if (topic === undefined) throw new Error('The fixture has a topic')
    const limited = (itemLimit: number | undefined): BotConfiguration => ({
      ...live,
      topics: live.topics.map((one) =>
        one === topic ? { ...one, ...(itemLimit !== undefined && { itemLimit }) } : one
      )
    })

    expect(configurationChanges(live, limited(4))).toEqual([
      { kind: CHANGE_KIND.TopicItemLimit, subject: topic.name, from: 'off', to: '4' }
    ])
    expect(configurationChanges(limited(4), limited(7))).toEqual([
      { kind: CHANGE_KIND.TopicItemLimit, subject: topic.name, from: '4', to: '7' }
    ])
    expect(configurationChanges(limited(4), live)).toEqual([
      { kind: CHANGE_KIND.TopicItemLimit, subject: topic.name, from: '4', to: 'off' }
    ])
    expect(configurationChanges(limited(4), limited(4))).toEqual([])
  })

  it('tell a source and its feeds, a blocked site, a fixed item and the template of a channel', () => {
    const feeds = { id: 'rss', kind: SOURCE_KIND.Rss, enabled: true, maxCandidates: 10, feeds: [] }
    const before: BotConfiguration = { ...live, sources: { ...live.sources, sources: [feeds], blocked: [] } }
    const after: BotConfiguration = {
      ...before,
      sources: {
        ...before.sources,
        sources: [{ ...feeds, feeds: [{ domain: 'example.com', url: 'https://example.com/rss' }] }],
        blocked: ['spam.example']
      },
      destinations: [{ ...main, template: { ...main.template, header: { ...main.template.header, text: 'Other' } } }]
    }

    expect(configurationChanges(before, after)).toEqual([
      { kind: CHANGE_KIND.FeedAdded, subject: 'example.com' },
      { kind: CHANGE_KIND.BlockedAdded, subject: 'spam.example' },
      { kind: CHANGE_KIND.TemplateChanged, subject: main.channel }
    ])
    expect(configurationChanges(after, before).map(({ kind }) => kind)).toEqual([
      CHANGE_KIND.FeedRemoved,
      CHANGE_KIND.BlockedRemoved,
      CHANGE_KIND.TemplateChanged
    ])
  })
})

describe('the change of the option to leave out media from Russia', () => {
  it('is told when it is turned on and when it is turned off, and not when it stays', () => {
    const off: BotConfiguration = { ...live, sources: { ...live.sources, leaveOutRussia: false } }
    const on: BotConfiguration = { ...live, sources: { ...live.sources, leaveOutRussia: true } }

    expect(configurationChanges(off, on)).toEqual([{ kind: CHANGE_KIND.RussiaLeftOut }])
    expect(configurationChanges(on, off)).toEqual([{ kind: CHANGE_KIND.RussiaKept }])
    expect(configurationChanges(on, on)).toEqual([])
  })
})

describe('the changes of what a bot leaves out, writes by and reads', () => {
  const excluding = { group: 'Sports', words: ['football'] }

  const plain: BotConfiguration = {
    ...live,
    exclude: [],
    topics: live.topics.map((topic) => ({ ...topic, fixedItems: [] }))
  }

  it('tell an excluding group added, changed and removed, and the notes on the language', () => {
    const added: BotConfiguration = { ...plain, exclude: [excluding], languageNotes: ['No slang'] }

    expect(configurationChanges(plain, added)).toEqual([
      { kind: CHANGE_KIND.ExclusionAdded, subject: 'Sports' },
      { kind: CHANGE_KIND.NotesChanged }
    ])
    expect(
      configurationChanges(added, { ...added, exclude: [{ ...excluding, words: ['football', 'tennis'] }] })
    ).toEqual([{ kind: CHANGE_KIND.ExclusionChanged, subject: 'Sports' }])
    expect(configurationChanges(added, { ...added, exclude: [] })).toEqual([
      { kind: CHANGE_KIND.ExclusionRemoved, subject: 'Sports' }
    ])
  })

  it('tell a topic changed and its fixed items added, changed and removed', () => {
    const item = fixedItemSchema.parse({
      kind: 'search',
      id: 'rates',
      position: 1,
      emoji: '💵',
      text: 'Rate {rate}',
      subject: ['the rate'],
      query: 'rate',
      sources: [],
      description: 'the rate',
      fields: [{ name: 'rate', type: 'number', description: 'the rate' }]
    }) as Extract<FixedItem, { kind: 'search' }>
    const base = plain.topics[0]
    if (base === undefined) throw new Error('the configuration has a topic')
    const withItem = (topic: typeof base): BotConfiguration => ({
      ...plain,
      topics: plain.topics.map((one) => (one === base ? topic : one))
    })
    const added = withItem({ ...base, fixedItems: [item] })

    expect(
      configurationChanges(plain, {
        ...plain,
        topics: plain.topics.map((one) => (one === base ? { ...one, note: 'A note' } : one))
      })
    ).toEqual([{ kind: CHANGE_KIND.TopicChanged, subject: base.name }])
    expect(configurationChanges(plain, added)).toEqual([
      { kind: CHANGE_KIND.FixedItemAdded, subject: 'rates', to: base.name }
    ])
    expect(
      configurationChanges(added, withItem({ ...base, fixedItems: [{ ...item, description: 'another description' }] }))
    ).toEqual([{ kind: CHANGE_KIND.FixedItemChanged, subject: 'rates', to: base.name }])
    expect(configurationChanges(added, plain)).toEqual([
      { kind: CHANGE_KIND.FixedItemRemoved, subject: 'rates', to: base.name }
    ])
  })

  it('tell a source added, removed and switched off, a blocked site lifted, the rules of outlets and of the review', () => {
    const google = {
      id: 'google',
      kind: SOURCE_KIND.GoogleNewsRss,
      enabled: true,
      maxCandidates: 10,
      searchesPerRun: 1,
      edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
      url: 'https://news.google.com/rss/search',
      requestSpacingMs: 2000
    }
    const before: BotConfiguration = { ...live, sources: { ...live.sources, sources: [], blocked: ['spam.example'] } }
    const withSource: BotConfiguration = { ...before, sources: { ...before.sources, sources: [google] } }

    expect(configurationChanges(before, withSource)).toEqual([
      { kind: CHANGE_KIND.SourceAdded, subject: SOURCE_KIND.GoogleNewsRss }
    ])
    expect(configurationChanges(withSource, before)).toEqual([
      { kind: CHANGE_KIND.SourceRemoved, subject: SOURCE_KIND.GoogleNewsRss }
    ])
    expect(
      configurationChanges(withSource, {
        ...withSource,
        sources: { ...withSource.sources, sources: [{ ...google, enabled: false }], blocked: [] }
      })
    ).toEqual([
      { kind: CHANGE_KIND.SourceChanged, subject: SOURCE_KIND.GoogleNewsRss },
      { kind: CHANGE_KIND.BlockedRemoved, subject: 'spam.example' }
    ])
    expect(
      configurationChanges(before, {
        ...before,
        sources: { ...before.sources, outlets: { ...before.sources.outlets, maxAdded: 1 } },
        timeZone: before.timeZone === 'UTC' ? 'Europe/Kyiv' : 'UTC',
        reviewRules: { ...before.reviewRules, waitHours: before.reviewRules.waitHours + 1 }
      }).map(({ kind }) => kind)
    ).toEqual([CHANGE_KIND.OutletsChanged, CHANGE_KIND.TimeZone, CHANGE_KIND.ReviewRules])
  })

  it('tell a feed taken from a source with feeds, and a description changed', () => {
    const feeds = {
      id: 'rss',
      kind: SOURCE_KIND.Rss,
      enabled: true,
      maxCandidates: 10,
      feeds: [{ domain: 'example.com', url: 'https://example.com/rss' }]
    }
    const before: BotConfiguration = { ...live, sources: { ...live.sources, sources: [feeds] } }

    expect(
      configurationChanges(before, {
        ...before,
        description: 'Another description',
        sources: { ...before.sources, sources: [{ ...feeds, feeds: [] }] }
      })
    ).toEqual([{ kind: CHANGE_KIND.Description }, { kind: CHANGE_KIND.FeedRemoved, subject: 'example.com' }])
  })
})

describe('the draft of a bot’s settings over its live channels', () => {
  const second = { ...main, id: 'second', channel: '@second', mode: 'test' as const }

  it('keeps the live channels with their modes, and takes the draft’s template for each', () => {
    const draft: BotConfiguration = {
      ...live,
      description: 'Draft',
      destinations: [
        { ...main, mode: 'off', template: { ...main.template, header: { ...main.template.header, text: 'D' } } }
      ]
    }

    const composed = draftOverLive({ ...live, destinations: [main, second] }, draft)

    expect(composed.description).toBe('Draft')
    // The mode is the live one, whatever the draft held; a channel it never knew has its live template
    expect(composed.destinations.map(({ id, mode }) => [id, mode])).toEqual([
      ['main', 'live'],
      ['second', 'test']
    ])
    expect(composed.destinations[0]?.template.header.text).toBe('D')
    expect(composed.destinations[1]?.template).toEqual(second.template)
  })

  it('drops a channel that the live settings no longer have', () => {
    expect(draftOverLive({ ...live, destinations: [second] }, live).destinations.map(({ id }) => id)).toEqual([
      'second'
    ])
  })
})

describe('the save of a draft', () => {
  it('names the live version it is made over, or the revision of the draft it read', () => {
    expect(saveDraftSchema.safeParse({ version: 1, configuration: live }).success).toBe(true)
    expect(saveDraftSchema.safeParse({ revision: 2, configuration: live }).success).toBe(true)
    expect(saveDraftSchema.safeParse({ configuration: live }).success).toBe(false)
  })
})
