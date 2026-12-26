import {
  ASKED_SITE_LANGUAGES,
  BOT_LANGUAGE,
  type BotLanguage,
  googleNewsSourceOf,
  newChannelTemplate,
  offeredLanguages,
  offeredLanguageSchema,
  ofLanguage,
  OFFERED_LANGUAGES,
  OPTIONAL_SITE_LANGUAGES,
  PREVIEW_LANGUAGES,
  SERVICE_TEXTS,
  sendNoticeSchema,
  setPreviewLanguages,
  SITE_LANGUAGES,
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

  it('offer all six to everyone, with no language left in preview (task 26.7)', () => {
    expect(PREVIEW_LANGUAGES).toEqual([])
    expect(WRITTEN_LANGUAGES).toEqual(ALL)
    expect(OFFERED_LANGUAGES).toEqual(ALL)
    expect(offeredLanguages()).toEqual(ALL)
  })

  it('hide a language that is in preview, as a language added later will be, and offer it where preview is on', () => {
    setPreviewLanguages(false, ['fr', 'de', 'pl'])
    expect(offeredLanguages()).toEqual(['uk', 'en', 'ru'])
    setPreviewLanguages(true, ['fr', 'de', 'pl'])
    expect(offeredLanguages()).toEqual(ALL)
    setPreviewLanguages(false)
    expect(offeredLanguages()).toEqual(ALL)
  })

  it.each(['fr', 'de', 'pl'])('refuse %s in a request that names a language while it is in preview', (language) => {
    setPreviewLanguages(false, ['fr', 'de', 'pl'])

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

  it.each(ALL)('take %s in a request that names a language', (language) => {
    expect(offeredLanguageSchema.safeParse(language).success).toBe(true)
    expect(updateAccountSchema.safeParse({ language }).success).toBe(true)
    expect(
      signUpSchema.safeParse({
        email: 'a@example.test',
        password: 'A-long-password-1',
        language,
        acceptsTerms: true
      }).success
    ).toBe(true)
  })

  it('refuse a language the service does not know', () => {
    expect(offeredLanguageSchema.safeParse('ja').success).toBe(false)
  })

  it.each(ALL)('hold a table entry for %s in every table of the contracts', (language) => {
    expect(SERVICE_TEXTS[language].header).toContain('{date}')
    expect(newChannelTemplate(language).header.text).toBe(SERVICE_TEXTS[language].header)
    expect(googleNewsSourceOf(language)).toHaveProperty('edition.hl', expect.any(String))
  })

  it('read a table by language, English where the language has no text of its own', () => {
    const table = { uk: 'так', en: 'yes', ru: 'да', fr: 'oui', de: 'ja', pl: 'tak' }

    expect(ofLanguage(table, 'fr')).toBe('oui')
    expect(ofLanguage(table, 'de')).toBe('ja')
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

describe('the languages of the website that an editor writes (26.5)', () => {
  it('are every language the code knows, with Ukrainian and English asked for and the others optional', () => {
    expect([...SITE_LANGUAGES]).toEqual(Object.values(BOT_LANGUAGE))
    expect([...ASKED_SITE_LANGUAGES]).toEqual(['uk', 'en'])
    expect(OPTIONAL_SITE_LANGUAGES).toEqual(['ru', 'fr', 'de', 'pl'])
  })

  it('take a notice in each of them, Ukrainian and English alone asked for', () => {
    const id = '00000000-0000-4000-8000-000000000001'

    expect(sendNoticeSchema.safeParse({ id, uk: 'a', en: 'b' }).success).toBe(true)
    expect(sendNoticeSchema.safeParse({ id, uk: 'a', en: 'b', ru: 'c', fr: 'd', de: 'e', pl: 'f' }).success).toBe(true)
    expect(sendNoticeSchema.safeParse({ id, uk: 'a', en: 'b', fr: '' }).success).toBe(false)
    expect(sendNoticeSchema.safeParse({ id, uk: 'a', fr: 'd' }).success).toBe(false)
  })
})
