import { BOT_LANGUAGE, createBotSchema, setPreviewLanguages } from '@quaerentor/contracts'
import { copyNameOf } from '../../src/lib/bots/copy-name'
import { newBotOf } from '../../src/lib/bots/new-bot'

describe('the setup of a new bot', () => {
  afterEach(() => {
    setPreviewLanguages(false)
  })

  it.each([
    ['uk', 'UA:uk'],
    ['en', 'US:en'],
    ['ru', 'UA:ru'],
    ['fr', 'FR:fr'],
    ['de', 'DE:de'],
    ['pl', 'PL:pl']
  ] as const)('is one the contract takes and the Free plan allows, with the edition of %s', (language, ceid) => {
    // French, German and Polish are offered to nobody before task 26.7: the contract takes them where the languages in preview are on
    setPreviewLanguages(true)
    const body = newBotOf({ name: 'News', topic: 'Energy' }, language)

    const parsed = createBotSchema.parse(body)
    expect(parsed.configuration).toMatchObject({
      description: 'Energy',
      topics: [{ name: 'Energy', fixedItems: [] }],
      include: [{ words: ['Energy'], queries: ['Energy'] }],
      retention: { enabled: false },
      destinations: []
    })
    expect(parsed.configuration.sources.sources).toMatchObject([{ kind: 'google-news-rss', edition: { ceid } }])
    // The language, the time zone and the schedule are the user's and the service's, which the API gives a bot that names none
    expect(parsed.configuration.language).toBeUndefined()
    expect(parsed.configuration.schedule).toBeUndefined()
    expect(Object.values(BOT_LANGUAGE)).toContain(language === 'de' ? 'en' : language)
  })
})

describe('the name of a copy', () => {
  const pattern = (name: string): string => `${name} (copy)`

  it('is the pattern with the name, and cuts a long name so that the whole fits the API', () => {
    expect(copyNameOf('News', pattern)).toBe('News (copy)')
    const long = copyNameOf('x'.repeat(100), pattern)
    expect(long).toHaveLength(100)
    expect(long.endsWith(' (copy)')).toBe(true)
    expect(copyNameOf(`${'x'.repeat(93)} `, pattern).length).toBeLessThanOrEqual(100)
  })
})
