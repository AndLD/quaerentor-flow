import type { BotLanguage } from '@quaerentor/contracts'
import { PREVIEW_LANGUAGES } from '@quaerentor/contracts'
import { written } from '../../src/i18n/messages'
import { WRITTEN_LOCALES } from '../../src/i18n/locales'

type Texts = Record<string, string>

function flat(value: unknown, path = '', into: Texts = {}): Texts {
  if (typeof value === 'string') into[path] = value
  else if (typeof value === 'object' && value !== null)
    for (const [key, child] of Object.entries(value)) flat(child, path === '' ? key : `${path}.${key}`, into)
  return into
}

/**
 * The arguments of a message, read as ICU reads it: the name after a `{`, and, inside the branches of a `plural` or a `select`, the arguments of the
 * branch's own text. A branch's text is no argument, so a word that stands alone in one (`{auf Deutsch}`, `{Deutsch}`) is not taken for one.
 */
function argumentsOf(text: string): string[] {
  const names = new Set<string>()
  // Reads a message from `from` up to the `}` that closes it, or to the end; returns where it stopped
  const message = (from: number): number => {
    let at = from
    while (at < text.length && text[at] !== '}') at = text[at] === '{' ? argument(at + 1) : at + 1
    return at
  }
  // Reads an argument that starts after its `{`; returns the index after its closing `}`
  const argument = (start: number): number => {
    const head = /^\s*(\w+)\s*(?:,\s*(\w+)\s*)?/.exec(text.slice(start))
    const name = head?.[1]
    if (name !== undefined) names.add(name)
    let at = start + (head?.[0].length ?? 0)
    if (head?.[2] === undefined || !/^(plural|select|selectordinal)$/.test(head[2])) {
      while (at < text.length && text[at] !== '}') at++
      return at + 1
    }
    at = text[at] === ',' ? at + 1 : at
    while (at < text.length && text[at] !== '}') {
      if (text[at] === '{') {
        at = message(at + 1) + 1
      } else at++
    }
    return at + 1
  }
  message(0)
  return [...names]
}
const placeholders = (text: string): string => argumentsOf(text).sort().join(',')
const tags = (text: string): string =>
  [...text.matchAll(/<\/?\w+[^>]*>/g)]
    .map(([tag]) => tag)
    .sort()
    .join('|')
const selectors = (text: string): string[] =>
  [...text.matchAll(/\b(zero|one|two|few|many|other|=\d+)\s*\{/g)].map(([, form]) => form ?? '')
/** The categories of a plural (`one`, `few`, `many`, `other`) that a text writes, and its exact numbers (`=0`). */
const categories = (text: string): string =>
  [...new Set(selectors(text).filter((form) => !form.startsWith('=')))].sort().join(',')
const numbers = (text: string): string =>
  selectors(text)
    .filter((form) => form.startsWith('='))
    .sort()
    .join(',')

/**
 * The categories of a plural that a language must write (CLDR's cardinal ones, `other` last): French and German tell one from many, Polish also
 * the few (2 to 4) from the many (5 and more). Russian is held to the same selectors as Ukrainian, as it always was.
 */
const NEEDED_FORMS: Readonly<Partial<Record<BotLanguage, readonly string[]>>> = {
  fr: ['one', 'other'],
  de: ['one', 'other'],
  pl: ['one', 'few', 'many', 'other']
}
const hasPlural = (text: string): boolean => /,\s*plural\s*,/.test(text)

const texts = Object.fromEntries(Object.entries(written).map(([locale, tree]) => [locale, flat(tree)]))
const ukrainian = texts['uk'] ?? {}
const preview: readonly string[] = PREVIEW_LANGUAGES
const everyLanguage = Object.keys(written) as BotLanguage[]
/** The languages checked against Ukrainian: English is the other source, whose texts were never written to the same shape (its plurals are `one` and `other`). */
const checked = everyLanguage.filter((locale) => locale !== 'uk' && locale !== 'en')

/** What is wrong with the texts a language has, against the Ukrainian ones: the same placeholders, tags and plural forms of its own language. */
function problemsOf(locale: BotLanguage): string[] {
  const own = texts[locale] ?? {}
  return Object.entries(own).flatMap(([key, text]) => {
    const source = ukrainian[key]
    if (source === undefined) return [`${key}: no such text in Ukrainian`]
    const needed = NEEDED_FORMS[locale]
    const pluralProblem =
      !hasPlural(source) || needed === undefined
        ? categories(source) === categories(text)
          ? ''
          : `${key}: plural forms`
        : needed.every((form) => selectors(text).includes(form))
          ? ''
          : `${key}: plural forms are not ${needed.join(', ')}`
    return [
      placeholders(source) === placeholders(text) ? '' : `${key}: placeholders`,
      tags(source) === tags(text) ? '' : `${key}: tags`,
      numbers(source) === numbers(text) ? '' : `${key}: exact numbers of a plural`,
      pluralProblem
    ].filter((problem) => problem !== '')
  })
}

describe('the messages of the six languages (I-91, task 26.1)', () => {
  it.each(checked)(
    'hold in %s only texts with the placeholders, tags and plural forms of the Ukrainian ones',
    (locale) => {
      expect(problemsOf(locale)).toEqual([])
    }
  )

  it.each(WRITTEN_LOCALES)('hold in %s every text that Ukrainian holds', (locale) => {
    const missing = Object.keys(ukrainian).filter((key) => texts[locale]?.[key] === undefined)
    expect(missing).toEqual([])
  })

  // A language that is in preview is being translated: what it has not written yet is English, so it may hold fewer texts than Ukrainian. Task 26.7
  // emptied the list, so every language holds them all (above); a language added later joins the list until it does
  it('lets a language in preview hold no more texts than Ukrainian', () => {
    for (const locale of everyLanguage.filter((known) => preview.includes(known)))
      expect(Object.keys(texts[locale] ?? {}).length).toBeLessThanOrEqual(Object.keys(ukrainian).length)
  })

  it('reads the arguments of a message as ICU does, not a word of a branch for one', () => {
    expect(
      placeholders(
        'Hello {name}, {n, plural, one {# bot of {owner}} other {# bots}} {a, select, x {Deutsch} other {auf Deutsch}}'
      )
    ).toBe('a,n,name,owner')
    expect(placeholders('no arguments here, only <b>a tag</b> and a # sign')).toBe('')
  })

  it('has no Ukrainian letter in the Russian messages', () => {
    const found = Object.entries(texts['ru'] ?? {}).filter(([, text]) => /[іїєґІЇЄҐ’]/.test(text))
    expect(found.map(([key]) => key)).toEqual([])
  })

  it.each(['fr', 'de', 'pl'] as const)('has no Cyrillic letter in the %s messages', (locale) => {
    const found = Object.entries(texts[locale] ?? {}).filter(([, text]) => /\p{Script=Cyrillic}/u.test(text))
    expect(found.map(([key]) => key)).toEqual([])
  })
})
