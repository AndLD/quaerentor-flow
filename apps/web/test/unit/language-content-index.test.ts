import { contentOf, olderLanguageOf } from '../../src/lib/site/language-content'

describe('the content of a language that has a file of its own (task 26.7)', () => {
  it.each(['fr', 'de', 'pl'] as const)('is held for %s, and read from the older tables for no other', (locale) => {
    expect(contentOf(locale)).toBeDefined()
    expect(olderLanguageOf(locale)).toBe('en')
  })

  it.each(['uk', 'en', 'ru'] as const)(
    'is held for %s in the older tables, which read their own language',
    (locale) => {
      expect(contentOf(locale)).toBeUndefined()
      expect(olderLanguageOf(locale)).toBe(locale)
    }
  )
})
