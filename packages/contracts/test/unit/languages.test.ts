import {
  BOT_LANGUAGE,
  type BotLanguage,
  googleNewsSourceOf,
  newChannelTemplate,
  offeredLanguages,
  offeredLanguageSchema,
  ofLanguage,
  OFFERED_LANGUAGES,
  PREVIEW_LANGUAGES,
  SERVICE_TEXTS,
  setPreviewLanguages,
  signUpSchema,
  textInLanguage,
  updateAccountSchema,
  WRITTEN_LANGUAGES
} from '../../src/index.js'

const ALL: readonly BotLanguage[] = Object.values(BOT_LANGUAGE)

afterEach(() => {
  setPreviewLanguages(false)
})

describe('the languages of the service (task 26.1)', () => {
  it('know six, in the order of the switch of the language', () => {
    expect(ALL).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
  })

  it('offer three to everyone, and French, German and Polish to nobody', () => {
    expect(PREVIEW_LANGUAGES).toEqual(['fr', 'de', 'pl'])
    expect(WRITTEN_LANGUAGES).toEqual(['uk', 'en', 'ru'])
    expect(OFFERED_LANGUAGES).toEqual(['uk', 'en', 'ru'])
    expect(offeredLanguages()).toEqual(['uk', 'en', 'ru'])
  })

  it('offer all six where the languages in preview are on, and the three again when they are off', () => {
    setPreviewLanguages(true)
    expect(offeredLanguages()).toEqual(ALL)
    setPreviewLanguages(false)
    expect(offeredLanguages()).toEqual(['uk', 'en', 'ru'])
  })

  it.each(['fr', 'de', 'pl'])('refuse %s in a request that names a language while it is hidden', (language) => {
    expect(offeredLanguageSchema.safeParse(language).success).toBe(false)
    expect(updateAccountSchema.safeParse({ language }).success).toBe(false)
    expect(
      signUpSchema.safeParse({
        email: 'a@example.test',
        password: 'A-long-password-1',
        language,
        acceptsTerms: true
      }).success
    ).toBe(false)
  })

  it.each(['fr', 'de', 'pl'])('take %s in a request where the languages in preview are on', (language) => {
    setPreviewLanguages(true)

    expect(offeredLanguageSchema.safeParse(language).success).toBe(true)
    expect(updateAccountSchema.safeParse({ language }).success).toBe(true)
  })

  it.each(['uk', 'en', 'ru'])('always take %s, and refuse a language the service does not know', (language) => {
    expect(offeredLanguageSchema.safeParse(language).success).toBe(true)
    expect(offeredLanguageSchema.safeParse('ja').success).toBe(false)
  })

  it.each(ALL)('hold a table entry for %s in every table of the contracts', (language) => {
    expect(SERVICE_TEXTS[language].header).toContain('{date}')
    expect(newChannelTemplate(language).header.text).toBe(SERVICE_TEXTS[language].header)
    expect(googleNewsSourceOf(language)).toHaveProperty('edition.hl', expect.any(String))
  })

  it('read a table by language, English where the language has no text of its own', () => {
    const table = { uk: 'так', en: 'yes', ru: 'да', fr: 'oui' }

    expect(ofLanguage(table, 'fr')).toBe('oui')
    expect(ofLanguage(table, 'de')).toBe('yes')
    expect(ofLanguage(table, 'uk')).toBe('так')
  })

  it.each([
    ['uk', { uk: 'а', en: 'b' }, 'а'],
    ['uk', { en: 'b' }, 'b'],
    ['ru', { uk: 'а', en: 'b' }, 'а'],
    ['ru', { uk: 'а', en: 'b', ru: 'в' }, 'в'],
    ['fr', { uk: 'а', en: 'b' }, 'b'],
    ['de', { uk: 'а' }, 'а'],
    ['pl', { uk: 'а', en: 'b', pl: '' }, 'b'],
    ['pl', {}, undefined]
  ] as const)(
    'show a text in %s from %j as %j: the language’s own, else the order of the service',
    (language, texts, shown) => {
      expect(textInLanguage(texts as Partial<Record<BotLanguage, string>>, language)).toBe(shown)
    }
  )
})
