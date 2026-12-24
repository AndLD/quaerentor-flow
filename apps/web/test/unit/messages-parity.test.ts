import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'

type Texts = Record<string, string>

function flat(value: unknown, path = '', into: Texts = {}): Texts {
  if (typeof value === 'string') into[path] = value
  else if (typeof value === 'object' && value !== null)
    for (const [key, child] of Object.entries(value)) flat(child, path === '' ? key : `${path}.${key}`, into)
  return into
}

const placeholders = (text: string): string =>
  [...new Set([...text.matchAll(/\{\s*(\w+)\s*[,}]/g)].map(([, name]) => name))].sort().join(',')
const tags = (text: string): string =>
  [...text.matchAll(/<\/?\w+[^>]*>/g)]
    .map(([tag]) => tag)
    .sort()
    .join('|')
const forms = (text: string): string =>
  [...text.matchAll(/\b(zero|one|two|few|many|other|=\d+)\s*\{/g)]
    .map(([, form]) => form)
    .sort()
    .join(',')

const texts = Object.fromEntries(LOCALES.map((locale) => [locale, flat(messages[locale])]))
const ukrainian = texts['uk'] ?? {}

describe('the messages of the three languages (I-91)', () => {
  it('has in Russian the placeholders, tags and plural forms of Ukrainian', () => {
    const own = texts['ru'] ?? {}
    const different = Object.entries(ukrainian).flatMap(([key, text]) => {
      const other = own[key] ?? ''
      return [
        placeholders(text) === placeholders(other) ? '' : `${key}: placeholders`,
        tags(text) === tags(other) ? '' : `${key}: tags`,
        forms(text) === forms(other) ? '' : `${key}: plural forms`
      ].filter((problem) => problem !== '')
    })
    expect(different).toEqual([])
  })

  it('has no Ukrainian letter in the Russian messages', () => {
    const found = Object.entries(texts['ru'] ?? {}).filter(([, text]) => /[іїєґІЇЄҐ’]/.test(text))
    expect(found.map(([key]) => key)).toEqual([])
  })
})
