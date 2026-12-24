import { DEFAULT_LOCALE, localeOf } from '../../src/i18n/locales'
import { inLanguage, withoutBlankRussian } from '../../src/lib/site/in-language'

describe('the texts that have a language only where it was written (I-91)', () => {
  const written = { uk: 'Привіт', en: 'Hello', ru: 'Привет' }

  it('reads the text in the language of the page', () => {
    expect(inLanguage(written, 'ru')).toBe('Привет')
    expect(inLanguage(written, 'en')).toBe('Hello')
  })

  it.each([undefined, ''])('reads the Ukrainian text where the Russian is %p, never an empty one', (ru) => {
    expect(inLanguage({ uk: 'Привіт', en: 'Hello', ru }, 'ru')).toBe('Привіт')
  })

  it('drops a Russian text that is blank, and keeps one that is written', () => {
    expect(withoutBlankRussian({ uk: 'a', en: 'b', ru: '  ' })).toEqual({ uk: 'a', en: 'b' })
    expect(withoutBlankRussian({ uk: 'a', en: 'b' })).toEqual({ uk: 'a', en: 'b' })
    expect(withoutBlankRussian(written)).toEqual(written)
  })

  it('names the language of a page by its code, and Ukrainian for any other', () => {
    expect(localeOf('ru')).toBe('ru')
    expect(localeOf('en')).toBe('en')
    expect(localeOf('de')).toBe(DEFAULT_LOCALE)
  })
})
