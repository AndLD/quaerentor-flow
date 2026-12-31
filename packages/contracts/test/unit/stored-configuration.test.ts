import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { botConfigurationSchema, legacySecretName, readStoredConfiguration, sourceSchema } from '../../src/index.js'

type Json = Record<string, unknown>

/** The owner's files and settings of 0.1.0 as one bot's configuration. */
const owner = JSON.parse(readFileSync(new URL('../fixtures/owner-configuration.json', import.meta.url), 'utf8')) as Json

const stored = (change: (configuration: Json) => void): Json => {
  const configuration = structuredClone(owner)
  change(configuration)
  return configuration
}

describe('reading the settings of a bot that the store holds (I-179)', () => {
  it('reads settings that the strict schema accepts, with nothing left out', () => {
    expect(readStoredConfiguration(owner)).toEqual({
      readable: true,
      configuration: botConfigurationSchema.parse(owner),
      ignored: []
    })
  })

  it('leaves out a field of any depth that this version does not know, and names each one', () => {
    const newer = stored((configuration) => {
      configuration['newField'] = true
      ;(configuration['schedule'] as Json)['jitter'] = 5
      ;((configuration['destinations'] as Json[])[0] as Json)['pinned'] = 'yes'
      ;((configuration['topics'] as Json[])[0] as Json)['colour'] = 'red'
    })
    expect(botConfigurationSchema.safeParse(newer).success).toBe(false)

    const reading = readStoredConfiguration(newer)

    expect(reading.readable).toBe(true)
    expect(reading).toMatchObject({
      configuration: botConfigurationSchema.parse(owner),
      ignored: expect.arrayContaining([
        'newField',
        'schedule.jitter',
        'destinations.0.pinned',
        'topics.0.colour'
      ]) as unknown
    })
  })

  it('leaves out a field that is unknown inside an item of a union', () => {
    const newer = stored((configuration) => {
      const sources = (configuration['sources'] as Json)['sources'] as Json[]
      sources.forEach((source) => (source['weight'] = 3))
    })

    const reading = readStoredConfiguration(newer)

    expect(reading.readable).toBe(true)
    expect(reading).toMatchObject({ configuration: botConfigurationSchema.parse(owner) })
  })

  it('does not read a value that this version does not know: a language, or a blocked ending written in a way that it does not accept', () => {
    const languages = readStoredConfiguration(stored((configuration) => (configuration['language'] = 'klingon')))
    const endings = readStoredConfiguration(
      stored((configuration) => ((configuration['sources'] as Json)['blocked'] = ['.x1']))
    )

    expect(languages).toMatchObject({ readable: false, problems: [expect.stringContaining('language')] })
    expect(endings.readable).toBe(false)
  })

  it('does not read settings that lack a field, or that a field of an unknown name hides the lack of', () => {
    const lacking = stored((configuration) => {
      delete configuration['topics']
      configuration['extra'] = 1
    })

    expect(readStoredConfiguration(lacking)).toMatchObject({
      readable: false,
      problems: [expect.stringContaining('topics')]
    })
    expect(readStoredConfiguration(null).readable).toBe(false)
    expect(readStoredConfiguration('text').readable).toBe(false)
  })

  it('names at most ten problems', () => {
    const broken = stored((configuration) => {
      configuration['topics'] = Array.from({ length: 30 }, () => ({}))
    })

    const reading = readStoredConfiguration(broken)

    expect(reading.readable).toBe(false)
    expect(reading.readable ? [] : reading.problems).toHaveLength(10)
  })

  it('leaves the stored value as it was', () => {
    const newer = stored((configuration) => (configuration['newField'] = 1))
    const before = structuredClone(newer)

    readStoredConfiguration(newer)

    expect(newer).toEqual(before)
  })
})

describe('reading the requests that an older version stored with secret headers (I-196)', () => {
  it('reads each secret header as a header whose value is a variable of a secret named for it', () => {
    const older = stored((configuration) => {
      const topic = (configuration['topics'] as Json[])[0] as Json
      const item = (topic['fixedItems'] as Json[]).find((one) => one['kind'] === 'api') as Json
      for (const request of item['requests'] as Json[]) {
        request['headers'] = { Accept: 'text/html' }
        request['secretHeaders'] = ['X-Api-Key', '1st-key']
      }
    })
    const reading = readStoredConfiguration(older)
    expect(reading).toMatchObject({ readable: true, ignored: [] })
    const topic = reading.readable ? reading.configuration.topics[0] : undefined
    const item = topic?.fixedItems.find((one) => one.kind === 'api')
    expect(item?.kind === 'api' ? item.requests[0]?.headers : undefined).toEqual({
      Accept: 'text/html',
      'X-Api-Key': '{secret:X_API_KEY}',
      '1st-key': '{secret:H_1ST_KEY}'
    })
    expect(JSON.stringify(reading)).not.toContain('secretHeaders')
    expect(legacySecretName('x-api-key')).toBe('X_API_KEY')
  })
})

describe('settings that hold Bing News, read by a version that does not know it (28.6, the way back to 0.2.15)', () => {
  const withBing = stored((configuration) => {
    const sources = configuration['sources'] as { sources: Json[] }
    sources.sources.push({
      id: 'bing-news',
      kind: 'bing-news-rss',
      enabled: true,
      maxCandidates: 30,
      searchesPerRun: 1,
      market: 'uk-UA',
      url: 'https://www.bing.com/news/search'
    })
  })

  it('reads them here, with nothing left out', () => {
    expect(readStoredConfiguration(withBing)).toMatchObject({ readable: true, ignored: [] })
  })

  it('leaves a version that has no such kind of source unable to read them, which the way back must take out first', () => {
    // 0.2.15's union of the kinds of sources, which a stored `bing-news-rss` is not one of: the row is unreadable, and nothing is guessed
    const olderKinds = sourceSchema.options.filter((option) => option.shape.kind.value !== 'bing-news-rss')
    const olderSources = z.object({ sources: z.array(z.discriminatedUnion('kind', olderKinds as never)) })

    expect(olderSources.safeParse(withBing['sources']).success).toBe(false)
    const without = structuredClone(withBing)
    ;(without['sources'] as { sources: Json[] }).sources.pop()
    expect(olderSources.safeParse(without['sources']).success).toBe(true)
  })
})
