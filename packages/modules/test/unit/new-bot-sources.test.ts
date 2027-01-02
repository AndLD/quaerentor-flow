import { bingNewsSourceOf, type CreateBot, googleNewsSourceOf, type NewBotSearch } from '@quaerentor/contracts'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import type { PlanRecord } from '../../src/plans/application/limit-store.js'
import { UserLimits } from '../../src/plans/application/user-limits.js'
import { MemoryBots } from '../support/memory-bots.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  access: 'active' as const,
  googleOff: false,
  onboardingDone: false,
  tourDone: false,
  eraseAt: null,
  createdAt: new Date(0)
}
const at = new Date('2026-12-30T10:00:00Z')
const COPY_ID = '00000000-0000-4000-8000-0000000000c0'

/** What a new bot names when the page makes it: no source, no language, no schedule. */
const bare = (sources: CreateBot['configuration']['sources']['sources'] = []): CreateBot['configuration'] => {
  const named = Object.fromEntries(
    Object.entries(ownerConfiguration).filter(([key]) => key !== 'schedule' && key !== 'language')
  ) as Omit<typeof ownerConfiguration, 'schedule' | 'language'>
  return {
    ...named,
    // Within what the Free plan allows a bot: two topics, no fixed item, no retention
    topics: ownerConfiguration.topics.slice(0, 2).map((topic) => ({ ...topic, fixedItems: [] })),
    // One query, so that the first budget of a new source is the one that the rule gives it (I-256); the tests of the rule ask for more
    include: ownerConfiguration.include.slice(0, 1).map((entry) => ({ ...entry, queries: entry.queries.slice(0, 1) })),
    retention: { enabled: false, days: 14 },
    sources: { ...ownerConfiguration.sources, sources }
  }
}

describe('the sources that a new bot starts with (28.7)', () => {
  let ids = 0
  const setup = (): { bots: Bots; chosen: NewBotSearch; store: MemoryBots } => {
    const chosen: NewBotSearch = { googleNews: true, bingNews: false }
    const store = new MemoryBots()
    const limits = new UserLimits(
      {
        recordOf: () => Promise.resolve<PlanRecord>({ plan: 'free', override: { bots: 'unlimited' } }),
        countBots: () => Promise.resolve(0),
        countRuns: () => Promise.resolve(0),
        saveOverride: () => Promise.resolve(false)
      },
      { now: () => at }
    )
    const bots = new Bots(
      store,
      new BotSchedules(new InMemoryJobQueue()),
      { now: () => at },
      () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
      limits,
      undefined,
      undefined,
      () => Promise.resolve({ ...chosen })
    )
    return { bots, chosen, store }
  }
  const sourcesOf = async (bots: Bots, request: CreateBot): Promise<unknown[]> => {
    const made = await bots.create(ANN, request)
    if (!made.ok) throw new Error('the bot is allowed')
    return made.value.configuration.sources.sources
  }

  it('gives a bot that names none Google News on and Bing News off, in the language of its user', async () => {
    const { bots } = setup()

    expect(await sourcesOf(bots, { name: 'One', configuration: bare() })).toEqual([
      googleNewsSourceOf('uk'),
      { ...bingNewsSourceOf('uk'), enabled: false }
    ])
  })

  /** The criteria of a bot with `counts` queries, one topic to each count. */
  const askingFor = (...counts: number[]): CreateBot['configuration'] => {
    const configuration = bare()
    return {
      ...configuration,
      topics: counts.map((_, index) => ({
        ...(configuration.topics[0] as (typeof configuration.topics)[number]),
        id: `t${String(index)}`
      })),
      include: counts.map((count, index) => ({
        topicId: `t${String(index)}`,
        words: ['word'],
        queries: Array.from({ length: count }, (_unused, query) => `query ${String(index)}.${String(query)}`)
      }))
    }
  }
  const budgetsOf = (sources: unknown[]): unknown[] =>
    (sources as { id: string; searchesPerRun?: number; maxCandidates: number }[]).map(
      ({ id, searchesPerRun, maxCandidates }) => ({ id, searchesPerRun, maxCandidates })
    )

  it('gives the searches of a bot made with its queries at once, as of an idea, the room for each of them (I-256)', async () => {
    const { bots } = setup()
    const made = await sourcesOf(bots, { name: 'Idea', configuration: askingFor(4, 7) })

    expect(budgetsOf(made)).toEqual([
      { id: 'google-news', searchesPerRun: 11, maxCandidates: 220 },
      { id: 'bing-news', searchesPerRun: 11, maxCandidates: 220 }
    ])
  })

  it('leaves a bot with no query the first budget, and never lowers one that the request sets (I-256)', async () => {
    const { bots } = setup()
    const roomy = [{ ...googleNewsSourceOf('uk'), searchesPerRun: 20, maxCandidates: 300 }]

    expect(budgetsOf(await sourcesOf(bots, { name: 'Empty', configuration: askingFor() }))[0]).toEqual({
      id: 'google-news',
      searchesPerRun: 1,
      maxCandidates: 30
    })
    expect(
      budgetsOf(
        await sourcesOf(bots, {
          name: 'Roomy',
          configuration: { ...askingFor(3), sources: { ...bare().sources, sources: roomy } }
        })
      )
    ).toEqual([{ id: 'google-news', searchesPerRun: 20, maxCandidates: 300 }])
  })

  it('gives a copy of a public bot and a copy of a bot of the user the room for the queries it brings (I-256)', async () => {
    const { bots } = setup()
    const own = [googleNewsSourceOf('uk')]
    const copied = await bots.createCopy(ANN, COPY_ID, {
      name: 'Copy',
      configuration: { ...askingFor(9), sources: { ...bare().sources, sources: own } }
    })

    expect(copied.ok && budgetsOf(copied.value.configuration.sources.sources)).toEqual([
      { id: 'google-news', searchesPerRun: 9, maxCandidates: 180 }
    ])
  })

  it('reads the choice at each new bot, each pair that one of them stays on, and leaves a bot that exists as it is', async () => {
    const { bots, chosen } = setup()
    const first = await bots.create(ANN, { name: 'First', configuration: bare() })
    if (!first.ok) throw new Error('the bot is allowed')

    Object.assign(chosen, { googleNews: false, bingNews: true })
    expect(await sourcesOf(bots, { name: 'Two', configuration: { ...bare(), language: 'en' } })).toEqual([
      { ...googleNewsSourceOf('en'), enabled: false },
      bingNewsSourceOf('en')
    ])
    Object.assign(chosen, { googleNews: true, bingNews: true })
    expect(await sourcesOf(bots, { name: 'Three', configuration: bare() })).toEqual([
      googleNewsSourceOf('uk'),
      bingNewsSourceOf('uk')
    ])

    const again = await bots.read(ANN, first.value.id)
    expect(again.ok && again.value.configuration.sources.sources).toEqual([
      googleNewsSourceOf('uk'),
      { ...bingNewsSourceOf('uk'), enabled: false }
    ])
  })

  it('keeps the sources that a request names, and the sites that it asks to leave out', async () => {
    const { bots } = setup()
    const own = [{ ...googleNewsSourceOf('uk'), id: 'mine', enabled: false }]

    expect(await sourcesOf(bots, { name: 'Own', configuration: bare(own) })).toEqual(own)
    const left = await bots.create(ANN, {
      name: 'Left',
      configuration: {
        ...bare(),
        sources: { ...bare().sources, blocked: ['a.example'], leaveOutRussia: true }
      }
    })
    expect(left.ok && left.value.configuration.sources).toMatchObject({
      blocked: ['a.example'],
      leaveOutRussia: true,
      sources: [{ id: 'google-news' }, { id: 'bing-news' }]
    })
  })

  it('gives a copy of a public bot what it brings, and none of the choice', async () => {
    const { bots, chosen } = setup()
    Object.assign(chosen, { googleNews: true, bingNews: true })

    const copied = await bots.createCopy(ANN, COPY_ID, { name: 'Copy', configuration: bare() })
    expect(copied.ok && copied.value.configuration.sources.sources).toEqual([])
    const own = [{ ...googleNewsSourceOf('uk'), id: 'theirs' }]
    const another = await bots.createCopy(ANN, '00000000-0000-4000-8000-0000000000c1', {
      name: 'Copy',
      configuration: bare(own)
    })
    expect(another.ok && another.value.configuration.sources.sources).toEqual(own)
  })

  it('has the code’s pair when it is made with none to read', async () => {
    const store = new MemoryBots()
    const limits = new UserLimits(
      {
        recordOf: () => Promise.resolve<PlanRecord>({ plan: 'free', override: {} }),
        countBots: () => Promise.resolve(0),
        countRuns: () => Promise.resolve(0),
        saveOverride: () => Promise.resolve(false)
      },
      { now: () => at }
    )
    const bots = new Bots(store, new BotSchedules(new InMemoryJobQueue()), { now: () => at }, () => COPY_ID, limits)

    expect(await sourcesOf(bots, { name: 'Plain', configuration: bare() })).toEqual([
      googleNewsSourceOf('uk'),
      { ...bingNewsSourceOf('uk'), enabled: false }
    ])
  })
})

describe('the starter set of the language that a new bot is given (28.9)', () => {
  let ids = 0
  const BBC = {
    id: '00000000-0000-4000-8000-0000000000b1',
    kind: 'feed' as const,
    address: 'https://feeds.bbci.co.uk/ukrainian/rss.xml'
  }
  const DW = { id: '00000000-0000-4000-8000-0000000000b2', kind: 'outlet' as const, address: 'dw.com' }
  const setup = (
    sets: Record<string, { id: string; kind: 'feed' | 'outlet'; address: string }[]>
  ): { bots: Bots; store: MemoryBots; sets: typeof sets } => {
    const store = new MemoryBots()
    const limits = new UserLimits(
      {
        recordOf: () => Promise.resolve<PlanRecord>({ plan: 'free', override: { bots: 'unlimited' } }),
        countBots: () => Promise.resolve(0),
        countRuns: () => Promise.resolve(0),
        saveOverride: () => Promise.resolve(false)
      },
      { now: () => at }
    )
    const bots = new Bots(
      store,
      new BotSchedules(new InMemoryJobQueue()),
      { now: () => at },
      () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
      limits,
      undefined,
      undefined,
      undefined,
      (language) => Promise.resolve(sets[language] ?? [])
    )
    return { bots, store, sets }
  }

  it('gives a bot as it was with every set empty', async () => {
    const { bots, store } = setup({})
    const made = await bots.create(ANN, { name: 'One', configuration: bare() })

    expect(made.ok && made.value.configuration.sources.sources.map(({ id }) => id)).toEqual([
      'google-news',
      'bing-news'
    ])
    expect(made.ok && store.given.get(made.value.id)).toEqual([])
  })

  it('gives the set of the language of the bot, its feeds in the configuration and its entries to the set of the bot', async () => {
    const { bots, store } = setup({ uk: [BBC, DW], en: [DW] })
    const made = await bots.create(ANN, { name: 'One', configuration: bare() })
    const english = await bots.create(ANN, { name: 'Two', configuration: { ...bare(), language: 'en' } })

    if (!made.ok || !english.ok) throw new Error('the bots are allowed')
    expect(made.value.configuration.sources.sources.map(({ id }) => id)).toEqual(['google-news', 'bing-news', 'rss'])
    expect(store.given.get(made.value.id)).toEqual([BBC.id, DW.id])
    expect(english.value.configuration.sources.sources.map(({ id }) => id)).toEqual(['google-news', 'bing-news'])
    expect(store.given.get(english.value.id)).toEqual([DW.id])
  })

  it('reads the set at each new bot and leaves a bot that exists as it is', async () => {
    const { bots, sets } = setup({})
    const first = await bots.create(ANN, { name: 'First', configuration: bare() })
    if (!first.ok) throw new Error('the bot is allowed')

    sets['uk'] = [BBC]
    const second = await bots.create(ANN, { name: 'Second', configuration: bare() })

    const again = await bots.read(ANN, first.value.id)
    expect(again.ok && again.value.configuration.sources.sources.map(({ id }) => id)).toEqual([
      'google-news',
      'bing-news'
    ])
    expect(second.ok && second.value.configuration.sources.sources.map(({ id }) => id)).toContain('rss')
  })

  it('gives a request that names sources, and a copy of a public bot, nothing of it', async () => {
    const { bots, store } = setup({ uk: [BBC, DW] })
    const own = [{ ...googleNewsSourceOf('uk'), id: 'mine' }]

    const named = await bots.create(ANN, { name: 'Own', configuration: bare(own) })
    const copied = await bots.createCopy(ANN, COPY_ID, { name: 'Copy', configuration: bare() })

    expect(named.ok && named.value.configuration.sources.sources).toEqual(own)
    expect(named.ok && store.given.get(named.value.id)).toEqual([])
    expect(copied.ok && copied.value.configuration.sources.sources).toEqual([])
    expect(store.given.get(COPY_ID)).toEqual([])
  })
})
