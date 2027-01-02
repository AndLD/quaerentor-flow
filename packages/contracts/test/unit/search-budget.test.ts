import {
  bingNewsSourceOf,
  BOT_LANGUAGE,
  type BotConfiguration,
  FIXED_ITEM_KIND,
  googleNewsSourceOf,
  MAX_CANDIDATES,
  searchesOfPlan,
  type Source,
  SOURCE_KIND,
  withSearchBudgetOf,
  withSearchBudgets,
  withSearchBudgetsOf
} from '../../src/index.js'

const queries = (count: number): string[] => Array.from({ length: count }, (_, index) => `query ${String(index)}`)

const include = (...counts: number[]): BotConfiguration['include'] =>
  counts.map((count, index) => ({ topicId: `topic-${String(index)}`, words: ['word'], queries: queries(count) }))

const searchItem = (id: string): BotConfiguration['topics'][number]['fixedItems'][number] =>
  ({ id, kind: FIXED_ITEM_KIND.Search }) as BotConfiguration['topics'][number]['fixedItems'][number]

const apiItem = (id: string): BotConfiguration['topics'][number]['fixedItems'][number] =>
  ({ id, kind: FIXED_ITEM_KIND.Api }) as BotConfiguration['topics'][number]['fixedItems'][number]

const topic = (
  fixedItems: BotConfiguration['topics'][number]['fixedItems'] = []
): BotConfiguration['topics'][number] => ({ id: 'topic-0', name: 'Topic', parts: [], fixedItems })

const google = (): Source => googleNewsSourceOf(BOT_LANGUAGE.Ukrainian)

const feeds: Source = { id: 'rss', kind: SOURCE_KIND.Rss, enabled: true, maxCandidates: 60, feeds: [] }

describe('the searches a run makes (I-256)', () => {
  it('counts the queries of every topic and part of the criteria', () => {
    expect(searchesOfPlan({ include: include(3, 1, 7), topics: [] })).toBe(11)
  })

  it('counts the fixed items filled from a search too, and not those filled from a request', () => {
    const topics = [topic([searchItem('a'), apiItem('b'), searchItem('c'), searchItem('d')])]

    expect(searchesOfPlan({ include: include(1), topics })).toBe(3)
  })

  it('is the larger of the criteria and the fixed items, as each stage of a run asks the sources for itself', () => {
    const topics = [topic([searchItem('a'), searchItem('b')])]

    expect(searchesOfPlan({ include: include(5), topics })).toBe(5)
    expect(searchesOfPlan({ include: include(1), topics })).toBe(2)
  })

  it('is none for a bot with no query and no fixed item', () => {
    expect(searchesOfPlan({ include: [], topics: [] })).toBe(0)
  })
})

describe('the budget of a source of search (I-256)', () => {
  it('grows to the queries of a run, and the candidates with it, twenty to each', () => {
    expect(withSearchBudgetOf(google(), 11)).toMatchObject({ searchesPerRun: 11, maxCandidates: 220 })
  })

  it.each([[SOURCE_KIND.GoogleNewsRss], [SOURCE_KIND.BingNewsRss]])('grows the source of %s', (kind) => {
    const source = kind === SOURCE_KIND.GoogleNewsRss ? google() : bingNewsSourceOf(BOT_LANGUAGE.English)

    expect(withSearchBudgetOf(source, 9)).toMatchObject({ kind, searchesPerRun: 9 })
  })

  it('grows the source of Tavily as the others, since the rule is one', () => {
    const tavily: Source = {
      id: 'tavily',
      kind: SOURCE_KIND.Tavily,
      enabled: true,
      maxCandidates: 30,
      searchesPerRun: 1,
      domains: []
    }

    expect(withSearchBudgetOf(tavily, 4)).toMatchObject({ searchesPerRun: 4, maxCandidates: 80 })
  })

  it('stops the candidates at the most that a source gives a run', () => {
    expect(withSearchBudgetOf(google(), 60)).toMatchObject({ searchesPerRun: 60, maxCandidates: MAX_CANDIDATES })
  })

  it('never lowers a number that a user set', () => {
    const roomy = { ...google(), searchesPerRun: 12, maxCandidates: 400 } as Source

    expect(withSearchBudgetOf(roomy, 3)).toEqual(roomy)
  })

  it('leaves a source that has the room as it is', () => {
    const source = { ...google(), searchesPerRun: 5, maxCandidates: 100 } as Source

    expect(withSearchBudgetOf(source, 5)).toEqual(source)
  })

  it('gives a source of feeds no budget of searches, only the candidates', () => {
    const grown = withSearchBudgetOf(feeds, 30)

    expect(grown).toMatchObject({ kind: SOURCE_KIND.Rss, maxCandidates: 240 })
    expect(grown).not.toHaveProperty('searchesPerRun')
  })

  it('keeps the first budget of a bot with no query, which is right for it', () => {
    expect(withSearchBudgetOf(google(), 0)).toEqual(google())
    expect(withSearchBudgetOf(google(), 1)).toEqual(google())
  })

  it('gives every source of a list the same budget', () => {
    const grown = withSearchBudgets([google(), bingNewsSourceOf(BOT_LANGUAGE.English), feeds], 8)

    expect(grown.map((source) => ('searchesPerRun' in source ? source.searchesPerRun : null))).toEqual([8, 8, null])
  })
})

describe('the budget of a bot’s sources by its own configuration (I-256)', () => {
  const configuration = (
    sources: Source[],
    counts: number[],
    fixedItems: BotConfiguration['topics'][number]['fixedItems'] = []
  ): BotConfiguration =>
    ({
      include: include(...counts),
      topics: [topic(fixedItems)],
      sources: { sources, blocked: [], leaveOutRussia: false, outlets: {} }
    }) as unknown as BotConfiguration

  it('gives a bot made with eleven queries and the first budget the room for all of them', () => {
    const made = withSearchBudgetsOf(configuration([google()], [4, 7]))

    expect(made.sources.sources[0]).toMatchObject({ searchesPerRun: 11, maxCandidates: 220 })
  })

  it('counts the fixed items filled from a search when they are more than the queries', () => {
    const made = withSearchBudgetsOf(
      configuration([google()], [1], [searchItem('a'), searchItem('b'), searchItem('c')])
    )

    expect(made.sources.sources[0]).toMatchObject({ searchesPerRun: 3 })
  })

  it('changes nothing but the sources', () => {
    const before = configuration([google(), feeds], [2, 2])
    const after = withSearchBudgetsOf(before)

    expect({ ...after, sources: before.sources }).toEqual(before)
    expect(after.sources.blocked).toBe(before.sources.blocked)
  })

  it('is its own fixed point: a bot that is saved again is saved as it is', () => {
    const once = withSearchBudgetsOf(configuration([google(), bingNewsSourceOf(BOT_LANGUAGE.English)], [9, 3]))

    expect(withSearchBudgetsOf(once)).toEqual(once)
  })
})
