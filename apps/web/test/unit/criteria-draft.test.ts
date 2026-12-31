import { DEFAULT_NEW_BOT_SEARCH, startingSearchSourcesOf } from '@quaerentor/contracts'
import {
  type CriteriaDraft,
  criteriaDraftOf,
  newGroupDraft,
  newTopicDraft,
  searchesOf,
  type TopicDraft,
  withCriteria,
  withNewPart,
  withoutPart
} from '../../src/lib/bots/criteria-draft'
import { criteriaProblemsOf, type CriteriaProblems } from '../../src/lib/bots/criteria-problems'
import { newBotOf } from '../../src/lib/bots/new-bot'
import { linesOf, textOfLines } from '../../src/lib/forms/lines'
import { richConfiguration as rich } from './bot-fixture'

const draft = criteriaDraftOf(rich)

/** The draft with the first topic, and its one section, changed. */
const withFirst = (topic: Partial<TopicDraft>, section: { words?: string; queries?: string } = {}): CriteriaDraft => ({
  ...draft,
  topics: draft.topics.map((other, index) =>
    index === 0 ? { ...other, sections: other.sections.map((one) => ({ ...one, ...section })), ...topic } : other
  )
})
const problemsOf = (changed: CriteriaDraft): CriteriaProblems =>
  criteriaProblemsOf(changed, withCriteria(rich, changed))

describe('a field of one value per line', () => {
  it('gives its lines trimmed, with no empty one, and shows a value on one line', () => {
    expect(linesOf(' light \n\n power grid\r\n ')).toEqual(['light', 'power grid'])
    expect(textOfLines(['light', 'power\ngrid'])).toBe('light\npower grid')
  })
})

describe('the criteria of a bot in the editor', () => {
  it('hold each topic with its words and queries, or those of its parts, and the sources with the search services it lacks', () => {
    expect(draft).toMatchObject({
      description: 'News of Ukraine',
      topics: [
        {
          id: 'energy',
          inParts: false,
          sections: [{ words: 'light\npower grid', queries: 'energy Ukraine\npower cuts' }]
        },
        { id: 'local', inParts: true, sections: [{ id: 'cities', name: 'Cities', words: 'Kyiv' }, { id: 'changes' }] },
        { id: 'economy', hasFixedItems: true }
      ],
      groups: [{ group: 'Front', words: 'assault\nlosses' }],
      sources: [
        { id: 'google-news', enabled: true },
        { id: 'rss', enabled: false },
        // A search service that the bot has not got is offered switched off, Bing News beside the web search
        { id: 'bing-news', kind: 'bing-news-rss', enabled: false },
        { id: 'tavily', kind: 'tavily', enabled: false }
      ],
      blocked: 'spam.example'
    })
    expect(searchesOf(draft)).toBe(5)
  })

  it('go back to the same configuration when nothing is changed, but for the budgets that a run of its queries needs', () => {
    const saved = withCriteria(rich, draft)

    expect({ ...saved, sources: rich.sources }).toEqual(rich)
    expect(saved.sources.sources).toMatchObject([
      // Five queries: a run of more queries than the budget of searches fails
      { id: 'google-news', searchesPerRun: 5, maxCandidates: 100 },
      { id: 'rss', maxCandidates: 240 }
    ])
    expect(saved.sources.blocked).toEqual(rich.sources.blocked)
  })

  it('adds Bing News to a bot when its user switches it on, in the market of the bot’s language, and never when it stays off', () => {
    const switched: CriteriaDraft = {
      ...draft,
      sources: draft.sources.map((source) => ({
        ...source,
        enabled: source.kind === 'bing-news-rss' || source.enabled
      }))
    }

    const saved = withCriteria(rich, switched)

    expect(saved.sources.sources.map(({ id }) => id)).toEqual(['google-news', 'rss', 'bing-news'])
    expect(saved.sources.sources.find(({ kind }) => kind === 'bing-news-rss')).toMatchObject({
      id: 'bing-news',
      enabled: true,
      market: 'uk-UA',
      url: 'https://www.bing.com/news/search',
      searchesPerRun: 5
    })
    expect(withCriteria(rich, draft).sources.sources.some(({ kind }) => kind === 'bing-news-rss')).toBe(false)
  })

  it('never lower a budget', () => {
    const [google] = rich.sources.sources
    if (google?.kind !== 'google-news-rss') throw new Error('The fixture has no Google News')
    const roomy = {
      ...rich,
      sources: { ...rich.sources, sources: [{ ...google, searchesPerRun: 12, maxCandidates: 400 }] }
    }

    expect(withCriteria(roomy, draft).sources.sources[0]).toMatchObject({ searchesPerRun: 12, maxCandidates: 400 })
  })

  it('map a changed topic, group, source and site', () => {
    const changed: CriteriaDraft = {
      ...withFirst({ name: ' Power ' }, { words: 'grid\n\n', queries: ' power ' }),
      groups: [{ ...newGroupDraft(), group: ' Ads ', words: 'ads' }],
      sources: draft.sources.map((source) => ({ ...source, enabled: source.kind === 'tavily' })),
      blocked: 'Ads.Example\n'
    }

    const saved = withCriteria(rich, changed)

    expect(saved.topics[0]).toEqual({ ...rich.topics[0], name: 'Power' })
    expect(saved.include[0]).toEqual({ topicId: 'energy', words: ['grid'], queries: ['power'] })
    expect(saved.exclude).toEqual([{ group: 'Ads', words: ['ads'] }])
    expect(saved.sources.sources).toMatchObject([
      { id: 'google-news', enabled: false },
      { id: 'rss', enabled: false },
      { id: 'tavily', enabled: true, searchesPerRun: 4, language: { code: 'uk', strict: false } }
    ])
    expect(saved.sources.blocked).toEqual(['ads.example'])
    expect(criteriaProblemsOf(changed, saved)).toEqual({})
  })

  it('add a topic of its own id, and split and join a topic without losing what was typed', () => {
    const added = newTopicDraft()
    expect(added.id).toMatch(/^topic-[0-9a-f]{8}$/)
    expect(newTopicDraft().id).not.toBe(added.id)

    const [energy] = draft.topics
    if (energy === undefined) throw new Error('The fixture has no topic')
    const split = withNewPart(energy)
    expect(split).toMatchObject({ inParts: true, sections: [{ words: 'light\npower grid' }, { words: '' }] })
    expect(withNewPart(split).sections).toHaveLength(3)
    expect(withoutPart(withNewPart(split), String(split.sections[1]?.id)).inParts).toBe(true)
    expect(withoutPart(split, String(split.sections[1]?.id))).toEqual(energy)
  })
})

describe('the problems of the criteria', () => {
  it('are none for a valid bot, the new one too', () => {
    expect(problemsOf(draft)).toEqual({})
    const made = newBotOf({ name: 'News', topic: 'Energy' }).configuration
    const fresh = {
      ...rich,
      ...made,
      // The server gives a new bot its search services (28.7): the page's body names none
      sources: { ...made.sources, sources: startingSearchSourcesOf('uk', DEFAULT_NEW_BOT_SEARCH) },
      language: 'uk' as const,
      timeZone: 'UTC'
    }
    const freshDraft = criteriaDraftOf(fresh)
    expect(criteriaProblemsOf(freshDraft, withCriteria(fresh, freshDraft))).toEqual({})
    expect(withCriteria(fresh, freshDraft)).toEqual(fresh)
  })

  it('name the field, and the line of a long query and of a wrong site', () => {
    expect(problemsOf({ ...draft, description: ' ' })).toEqual({ description: { kind: 'description' } })
    expect(problemsOf(withFirst({ name: '' }, { words: '', queries: '' }))).toEqual({
      'energy.name': { kind: 'topicName' },
      'energy/energy.words': { kind: 'words' },
      'energy/energy.queries': { kind: 'queries' }
    })
    expect(problemsOf(withFirst({}, { queries: `short\n${'x'.repeat(401)}` }))).toEqual({
      'energy/energy.queries': { kind: 'longQuery', line: 2 }
    })
    expect(problemsOf(withFirst({}, { queries: '1\n2\n3\n4\n5\n6' }))).toEqual({
      'energy/energy.queries': { kind: 'tooManyQueries' }
    })
    expect(problemsOf({ ...draft, blocked: 'ads.example\nhttps://x.example/a' })).toEqual({
      blocked: { kind: 'domain', line: 2 }
    })
  })

  it('name the part, the group and the sources', () => {
    const [, local] = draft.topics
    if (local === undefined) throw new Error('The fixture has no topic in parts')
    const nameless = {
      ...local,
      sections: local.sections.map((part) => ({ ...part, name: part.id === 'changes' ? '' : part.name }))
    }

    expect(problemsOf({ ...draft, topics: [nameless] })).toEqual({ 'local/changes.name': { kind: 'partName' } })
    expect(problemsOf({ ...draft, groups: [{ key: 'g', group: '', words: '' }] })).toEqual({
      'g.group': { kind: 'groupName' },
      'g.words': { kind: 'words' }
    })
    expect(problemsOf({ ...draft, sources: draft.sources.map((source) => ({ ...source, enabled: false })) })).toEqual({
      sources: { kind: 'noSource' }
    })
  })

  it('leave out what the editor does not show', () => {
    const odd = {
      ...rich,
      timeZone: 'Nowhere',
      topics: [
        ...rich.topics.map((topic) => ({ ...topic, icon: '' })),
        { id: 'ghost', name: '', parts: [], fixedItems: [] }
      ],
      include: [
        ...rich.include.map((entry) => ({ ...entry, partId: entry.partId ?? 'Not an id' })),
        { topicId: 'ghost', words: [], queries: [] }
      ],
      exclude: [...rich.exclude, { group: '', words: [] }],
      sources: { ...rich.sources, outlets: { ...rich.sources.outlets, maxAdded: -1 } }
    }

    expect(criteriaProblemsOf(draft, odd)).toEqual({})
  })
})
