import { createBotSchema } from '@quaerentor/contracts'
import { copyNameOf } from '../../src/lib/bots/copy-name'
import { botLanguageOf, newBotOf } from '../../src/lib/bots/new-bot'

describe('the setup of a new bot', () => {
  it('is one the contract takes and the Free plan allows, and names no source, which the server gives it (28.7)', () => {
    const body = newBotOf({ name: 'News', topic: 'Energy' })

    const parsed = createBotSchema.parse(body)
    expect(parsed.configuration).toMatchObject({
      description: 'Energy',
      topics: [{ name: 'Energy', fixedItems: [] }],
      include: [{ words: ['Energy'], queries: ['Energy'] }],
      retention: { enabled: false },
      destinations: []
    })
    expect(parsed.configuration.sources.sources).toEqual([])
    // The language, the time zone and the schedule are the user's and the service's, which the API gives a bot that names none
    expect(parsed.configuration.language).toBeUndefined()
    expect(parsed.configuration.schedule).toBeUndefined()
  })

  it('keeps the sites that its user asks to leave out', () => {
    const { configuration } = newBotOf(
      { name: 'News', topic: 'Energy' },
      { leaveOutRussia: true, blocked: ['a.example'] }
    )

    expect(configuration.sources).toMatchObject({ leaveOutRussia: true, blocked: ['a.example'], sources: [] })
  })
})

describe('the language of a new bot’s posts', () => {
  it('is the language that its user reads the website in, and English for one that no bot writes in', () => {
    expect(['uk', 'en', 'ru', 'fr', 'de', 'pl'].map(botLanguageOf)).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
    expect(['cs', ''].map(botLanguageOf)).toEqual(['en', 'en'])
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
