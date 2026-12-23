import { readFileSync } from 'node:fs'
import {
  botConfigurationSchema,
  CHANGE_KIND,
  type BotConfiguration,
  configurationChanges,
  draftOverLive,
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
