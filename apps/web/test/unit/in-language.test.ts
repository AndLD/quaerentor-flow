import { DEFAULT_LOCALE, localeOf } from '../../src/i18n/locales'
import { inLanguage, withoutBlankOptional } from '../../src/lib/site/in-language'

describe('the texts that have a language only where it was written (I-91, 26.5)', () => {
  const written = { uk: 'Привіт', en: 'Hello', ru: 'Привет', fr: 'Bonjour', de: 'Hallo', pl: 'Cześć' }

  it('reads the text in the language of the page', () => {
    expect(inLanguage(written, 'ru')).toBe('Привет')
    expect(inLanguage(written, 'en')).toBe('Hello')
    expect(inLanguage(written, 'fr')).toBe('Bonjour')
    expect(inLanguage(written, 'de')).toBe('Hallo')
    expect(inLanguage(written, 'pl')).toBe('Cześć')
  })

  it.each([undefined, ''])('reads the Ukrainian text where the Russian is %p, never an empty one', (ru) => {
    expect(inLanguage({ uk: 'Привіт', en: 'Hello', ru }, 'ru')).toBe('Привіт')
  })

  it.each(['fr', 'de', 'pl'] as const)(
    'reads the English text where %s has none, as the order of the service says',
    (language) => {
      expect(inLanguage({ uk: 'Привіт', en: 'Hello' }, language)).toBe('Hello')
      expect(inLanguage({ uk: 'Привіт', en: 'Hello', [language]: '' }, language)).toBe('Hello')
    }
  )

  it('reads Ukrainian, as it stands, where nothing is written for the page’s language and English is blank too', () => {
    expect(inLanguage({ uk: 'Привіт', en: '' }, 'en')).toBe('Привіт')
    expect(inLanguage({ uk: '', en: '' }, 'fr')).toBe('')
  })

  it('drops an optional language that is blank, and keeps one that is written', () => {
    expect(withoutBlankOptional({ uk: 'a', en: 'b', ru: '  ' })).toEqual({ uk: 'a', en: 'b' })
    expect(withoutBlankOptional({ uk: 'a', en: 'b', fr: '', de: ' ', pl: '' })).toEqual({ uk: 'a', en: 'b' })
    expect(withoutBlankOptional({ uk: 'a', en: 'b' })).toEqual({ uk: 'a', en: 'b' })
    expect(withoutBlankOptional(written)).toEqual(written)
  })

  it('keeps Ukrainian and English as typed, so that the schema refuses them blank', () => {
    expect(withoutBlankOptional({ uk: '', en: ' ', fr: 'Bonjour' })).toEqual({ uk: '', en: ' ', fr: 'Bonjour' })
  })

  it('names the language of a page by its code, and Ukrainian for any other', () => {
    expect(localeOf('ru')).toBe('ru')
    expect(localeOf('en')).toBe('en')
    expect(localeOf('xx')).toBe(DEFAULT_LOCALE)
  })
})
