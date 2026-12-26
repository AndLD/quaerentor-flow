import { readFileSync } from 'node:fs'
import {
  AREA_OF_SETTING,
  botConfigurationSchema,
  CHANGE_ITEM_KEY,
  configurationChangesOf,
  safeAddress,
  safeRequestAddress,
  settingsAreasOf,
  snapshotSettingsOf,
  VERSION_AREA,
  VERSION_AREAS,
  type BotConfiguration,
  type VersionArea
} from '../../src/index.js'

// What a version changed over the one before it (I-204): each place of the settings, a first version, several changes, and what is never shown.

const owner = botConfigurationSchema.parse(
  JSON.parse(readFileSync(new URL('../fixtures/owner-configuration.json', import.meta.url), 'utf8'))
)

type Mutation = (configuration: BotConfiguration) => BotConfiguration
const changed = (mutation: Mutation, from: BotConfiguration = owner): BotConfiguration =>
  mutation(structuredClone(from))

const areasOf = (after: BotConfiguration, before: BotConfiguration = owner): VersionArea[] =>
  configurationChangesOf(before, after).map(({ area }) => area)

const apiItemOf = (
  configuration: BotConfiguration
): Extract<BotConfiguration['topics'][0]['fixedItems'][0], { kind: 'api' }> => {
  const item = configuration.topics[0]?.fixedItems[0]
  if (item?.kind !== 'api') throw new Error('the fixture has an item of an API first')
  return item
}

const ownerTemplate = ((): BotConfiguration['destinations'][number]['template'] => {
  const template = owner.destinations[0]?.template
  if (template === undefined) throw new Error('the fixture has a channel')
  return template
})()

/** The configuration with the first request of its first API item changed. */
const withRequest = (
  configuration: BotConfiguration,
  change: (
    request: ReturnType<typeof apiItemOf>['requests'][number]
  ) => ReturnType<typeof apiItemOf>['requests'][number]
): BotConfiguration => {
  const next = structuredClone(configuration)
  const item = apiItemOf(next)
  const [first, ...rest] = item.requests
  if (first === undefined) throw new Error('the item has a request')
  item.requests = [change(first), ...rest]
  return next
}

/** One change for each place, the place it must be told in, and the lines that tell it. */
const PLACES: readonly { readonly name: string; readonly area: VersionArea; readonly change: Mutation }[] = [
  { name: 'the description', area: VERSION_AREA.Gathers, change: (c) => ({ ...c, description: 'Only the weather' }) },
  { name: 'the language', area: VERSION_AREA.Language, change: (c) => ({ ...c, language: 'en' }) },
  { name: 'a tag', area: VERSION_AREA.Tags, change: (c) => ({ ...c, tags: ['news'] }) },
  {
    name: 'a topic renamed',
    area: VERSION_AREA.Topics,
    change: (c) => ({ ...c, topics: c.topics.map((t, i) => (i === 1 ? { ...t, name: 'The army' } : t)) })
  },
  {
    name: 'the words of a topic',
    area: VERSION_AREA.Words,
    change: (c) => ({ ...c, include: c.include.map((entry, i) => (i === 0 ? { ...entry, words: ['bread'] } : entry)) })
  },
  {
    name: 'an exclusion',
    area: VERSION_AREA.Exclusions,
    change: (c) => ({ ...c, exclude: [{ group: 'sport', words: ['golf'] }] })
  },
  { name: 'a note', area: VERSION_AREA.Notes, change: (c) => ({ ...c, languageNotes: ['no slang'] }) },
  { name: 'the times', area: VERSION_AREA.Schedule, change: (c) => ({ ...c, schedule: { times: ['08:00'] } }) },
  { name: 'the time zone', area: VERSION_AREA.Schedule, change: (c) => ({ ...c, timeZone: 'Europe/Warsaw' }) },
  { name: 'the limit of items', area: VERSION_AREA.Limits, change: (c) => ({ ...c, itemLimit: 12 }) },
  { name: 'the look-back', area: VERSION_AREA.Limits, change: (c) => ({ ...c, lookBackHours: 12 }) },
  {
    name: 'the retention',
    area: VERSION_AREA.Limits,
    change: (c) => ({ ...c, retention: { enabled: true, days: 9 } })
  },
  {
    name: 'the limit of a topic',
    area: VERSION_AREA.Limits,
    change: (c) => ({ ...c, topics: c.topics.map((t, i) => (i === 0 ? { ...t, itemLimit: 4 } : t)) })
  },
  {
    name: 'a fixed item',
    area: VERSION_AREA.Requests,
    change: (c) => ({
      ...c,
      topics: c.topics.map((t, i) =>
        i === 0 ? { ...t, fixedItems: t.fixedItems.map((item) => ({ ...item, text: `${item.text} (NBU)` })) } : t
      )
    })
  },
  {
    name: 'a source switched on',
    area: VERSION_AREA.Sources,
    change: (c) => ({
      ...c,
      sources: {
        ...c.sources,
        sources: c.sources.sources.map((s) => (s.kind === 'google-news-rss' ? { ...s, enabled: true } : s))
      }
    })
  },
  {
    name: 'a blocked site',
    area: VERSION_AREA.Sources,
    change: (c) => ({ ...c, sources: { ...c.sources, blocked: ['.ru'] } })
  },
  {
    name: 'a channel',
    area: VERSION_AREA.Channels,
    change: (c) => ({ ...c, destinations: c.destinations.map((d) => ({ ...d, mode: 'off' as const })) })
  },
  {
    name: 'a template',
    area: VERSION_AREA.Templates,
    change: (c) => ({
      ...c,
      destinations: c.destinations.map((d) => ({
        ...d,
        template: { ...d.template, header: { ...d.template.header, text: 'Hello' } }
      }))
    })
  },
  { name: 'the review', area: VERSION_AREA.Review, change: (c) => ({ ...c, reviewBeforePublishing: true }) },
  {
    name: 'the rules of the review',
    area: VERSION_AREA.Review,
    change: (c) => ({ ...c, reviewRules: { ...c.reviewRules, waitHours: 5 } })
  }
]

describe('the places of a version’s changes (I-204)', () => {
  it('tells nothing for two settings that are the same, whatever the order of their keys', () => {
    const reordered = JSON.parse(
      JSON.stringify(Object.fromEntries(Object.entries(owner).reverse()))
    ) as BotConfiguration

    expect(configurationChangesOf(owner, owner)).toEqual([])
    expect(configurationChangesOf(owner, reordered)).toEqual([])
  })

  it.each(PLACES)('tells $name in its place, with what was and what is', ({ area, change }) => {
    const after = changed(change)
    const found = configurationChangesOf(owner, after)

    expect(found.map((each) => each.area)).toContain(area)
    const place = found.find((each) => each.area === area)
    expect(
      place !== undefined && (place.removed.length > 0 || place.added.length > 0 || place.reordered === true)
    ).toBe(true)
  })

  it.each(PLACES)('tells $name the same way for the library, which reads the same comparison', ({ change }) => {
    const after = changed(change)
    const library = settingsAreasOf(snapshotSettingsOf(after), snapshotSettingsOf(owner))
    const version = areasOf(after)

    for (const area of library) expect(version).toContain(area)
  })

  it('tells the words that went and the words that came for a change of a language', () => {
    const [change] = configurationChangesOf(
      owner,
      changed((c) => ({ ...c, language: 'en' }))
    )

    expect(change).toEqual({
      area: VERSION_AREA.Language,
      removed: [{ key: CHANGE_ITEM_KEY.Language, value: 'uk' }],
      added: [{ key: CHANGE_ITEM_KEY.Language, value: 'en' }]
    })
  })

  it('tells several changes, each in its place, in the order of the page', () => {
    const after = changed((c) => ({ ...c, language: 'en', itemLimit: 12, tags: ['news'], description: 'Weather' }))

    expect(areasOf(after)).toEqual([
      VERSION_AREA.Tags,
      VERSION_AREA.Gathers,
      VERSION_AREA.Language,
      VERSION_AREA.Limits
    ])
  })

  it('tells only the line that changed in a place with many lines', () => {
    const after = changed((c) => ({ ...c, schedule: { times: ['07:00', '19:00'] } }))
    const [change] = configurationChangesOf(owner, after)

    expect(change?.removed).toEqual([{ key: CHANGE_ITEM_KEY.Time, value: '16:00' }])
    expect(change?.added).toEqual([{ key: CHANGE_ITEM_KEY.Time, value: '19:00' }])
  })

  it('tells the same lines in another order as a change of the place', () => {
    const after = changed((c) => ({ ...c, topics: [...c.topics].reverse() }))
    const places = configurationChangesOf(owner, after)

    expect(places.find(({ area }) => area === VERSION_AREA.Topics)).toMatchObject({ reordered: true })
  })

  it('names the line of a feed that its user keeps private, and marks it', () => {
    const feeds = (c: BotConfiguration): { url: string }[] =>
      c.sources.sources.flatMap((s) => (s.kind === 'rss' ? s.feeds : []))
    const url = feeds(owner)[0]?.url ?? ''
    const after = changed((c) => ({
      ...c,
      sources: {
        ...c.sources,
        sources: c.sources.sources.map((s) => (s.kind === 'rss' ? { ...s, feeds: s.feeds.slice(1) } : s))
      }
    }))
    const [change] = configurationChangesOf(owner, after, { before: { isPrivateFeed: (each) => each === url } })

    expect(change?.removed).toContainEqual({ key: CHANGE_ITEM_KEY.Feed, value: url, private: true })
  })

  it('says that more changed than the line tells when a value of a request changed, and shows no value of it', () => {
    const secret = 'sk-live-0123456789'
    const before = withRequest(owner, (request) => ({
      ...request,
      headers: { Authorization: 'Bearer old-token-value' },
      query: { key: 'old-key-value' }
    }))
    const after = withRequest(before, (request) => ({
      ...request,
      headers: { Authorization: `Bearer ${secret}` },
      query: { key: secret }
    }))
    const places = configurationChangesOf(before, after)
    const told = JSON.stringify(places)

    expect(places.map(({ area }) => area)).toEqual([VERSION_AREA.Requests])
    expect(told).not.toContain(secret)
    expect(told).not.toContain('old-token-value')
    expect(told).not.toContain('old-key-value')
    expect(told).toContain('Authorization')
    expect(places[0]?.added).toContainEqual(
      expect.objectContaining({ key: CHANGE_ITEM_KEY.RequestHeaders, more: true })
    )
  })

  it('shows a secret of a request by its name and never by what it holds', () => {
    const after = withRequest(owner, (request) => ({
      ...request,
      headers: { Authorization: 'Bearer {secret:API_KEY}' },
      query: { token: '{secret:QUERY_TOKEN}' }
    }))
    const places = configurationChangesOf(owner, after)

    const secrets = (places[0]?.added ?? []).filter(({ key }) => key === CHANGE_ITEM_KEY.RequestSecret)
    expect(secrets.map(({ value }) => value.split(': ').at(-1)).sort()).toEqual(['API_KEY', 'QUERY_TOKEN'])
  })

  it('never shows the credentials, the query or the fragment of an address, whatever the password holds', () => {
    expect(safeAddress('https://user:pass@example.com/rss?key=abc#top')).toBe('https://example.com/rss?…')
    expect(safeAddress('https://example.com/rss')).toBe('https://example.com/rss')
    expect(safeAddress('https://user:p@ss@host.example/x')).toBe('https://host.example/x')
    expect(safeAddress('https://user:my pass@host.example/x')).toBe('https://host.example/x')
    expect(safeAddress('https:user:pass@host.example/x')).toBe('https:host.example/x')
    expect(safeAddress('https:\\\\user:pass@host.example/x')).toBe('https:\\\\host.example/x')
    expect(safeAddress('https://example.com/{date:yyyyMMdd}/x?a={secret:KEY}')).toBe(
      'https://example.com/{date:yyyyMMdd}/x?…'
    )
  })

  it('shows only the host of a data request, since a key may stand in its path', () => {
    expect(safeRequestAddress('https://api.telegram.org/bot123:ABC/getMe')).toBe('https://api.telegram.org/…')
    expect(safeRequestAddress('https://v6.exchangerate-api.com/v6/KEY/latest/USD?x=1')).toBe(
      'https://v6.exchangerate-api.com/…'
    )
    expect(safeRequestAddress('https://user:p@ss@bank.gov.ua')).toBe('https://bank.gov.ua')
  })

  it('tells two lines that the settings allow to repeat as two, and a rename of a topic only as a rename', () => {
    const twice = changed((c) => ({
      ...c,
      exclude: [
        { group: 'x', words: ['a'] },
        { group: 'x', words: ['b'] }
      ]
    }))
    const renamed = changed((c) => ({ ...c, topics: c.topics.map((t, i) => (i === 0 ? { ...t, name: 'Other' } : t)) }))

    expect(areasOf(twice, twice)).toEqual([])
    expect(areasOf(renamed)).toEqual([VERSION_AREA.Topics])
  })

  it('tells another order of the lines of a place that also has an added line, and a list of words that was cut in two', () => {
    const [first, ...others] = owner.schedule.times
    const added = changed((c) => ({
      ...c,
      schedule: { times: [...others, '23:00', ...(first === undefined ? [] : [first])] }
    }))
    const split = changed((c) => ({
      ...c,
      include: c.include.map((e, i) => (i === 0 ? { ...e, words: ['a, b'] } : e))
    }))
    const cut = changed((c) => ({
      ...c,
      include: c.include.map((e, i) => (i === 0 ? { ...e, words: ['a', 'b'] } : e))
    }))

    expect(configurationChangesOf(owner, added)[0]).toMatchObject({ area: VERSION_AREA.Schedule, reordered: true })
    expect(areasOf(cut, split)).toEqual([VERSION_AREA.Words])
  })
})

describe('every field of the settings has a place (I-204)', () => {
  it('names a place for each field of the configuration, and none that it lacks', () => {
    expect(Object.keys(AREA_OF_SETTING).sort()).toEqual(Object.keys(botConfigurationSchema.shape).sort())
  })

  it('has a line in the order of the page for each place', () => {
    expect(new Set(VERSION_AREAS).size).toBe(VERSION_AREAS.length)
    expect([...VERSION_AREAS].sort()).toEqual(Object.values(VERSION_AREA).sort())
  })

  it.each(Object.keys(AREA_OF_SETTING) as (keyof BotConfiguration)[])(
    'tells a change of %s in the place that the list names',
    (field) => {
      const place = AREA_OF_SETTING[field]
      const before = changed((c) => ({
        ...c,
        tags: ['a'],
        keptTemplates: [{ network: 'telegram', template: ownerTemplate }],
        reviewBeforePublishing: false
      }))
      const mutations: Record<keyof BotConfiguration, Mutation> = {
        description: (c) => ({ ...c, description: 'another' }),
        tags: (c) => ({ ...c, tags: ['b'] }),
        language: (c) => ({ ...c, language: 'en' }),
        timeZone: (c) => ({ ...c, timeZone: 'Europe/Warsaw' }),
        topics: (c) => ({ ...c, topics: c.topics.map((t, i) => (i === 1 ? { ...t, name: 'Other' } : t)) }),
        include: (c) => ({ ...c, include: c.include.map((e, i) => (i === 0 ? { ...e, queries: ['q'] } : e)) }),
        exclude: (c) => ({ ...c, exclude: [{ group: 'x', words: ['y'] }] }),
        languageNotes: (c) => ({ ...c, languageNotes: ['n'] }),
        sources: (c) => ({ ...c, sources: { ...c.sources, leaveOutRussia: !c.sources.leaveOutRussia } }),
        schedule: (c) => ({ ...c, schedule: { times: ['06:00'] } }),
        lookBackHours: (c) => ({ ...c, lookBackHours: 5 }),
        itemLimit: (c) => ({ ...c, itemLimit: 5 }),
        retention: (c) => ({ ...c, retention: { enabled: true, days: 7 } }),
        reviewBeforePublishing: (c) => ({ ...c, reviewBeforePublishing: true }),
        reviewRules: (c) => ({ ...c, reviewRules: { ...c.reviewRules, freeItems: !c.reviewRules.freeItems } }),
        destinations: (c) => ({ ...c, destinations: [] }),
        keptTemplates: (c) =>
          Object.fromEntries(Object.entries(c).filter(([key]) => key !== 'keptTemplates')) as BotConfiguration
      }
      const found = areasOf(mutations[field](structuredClone(before)), before)

      expect(found).toContain(place)
      expect(found).not.toContain(VERSION_AREA.Other)
    }
  )
})
