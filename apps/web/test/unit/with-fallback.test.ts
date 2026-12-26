import { withFallback } from '../../src/i18n/with-fallback'
import { DOC_PAGES, docContent } from '../../src/lib/site/docs'
import { legalContent } from '../../src/lib/legal/legal-content'
import { inLanguage } from '../../src/lib/site/in-language'
import { samplePostOf } from '../../src/lib/site/sample-posts'
import { contentDescriptionOf, contentEntryOf, contentNameOf } from '../../src/lib/site/content-catalog'
import { contentOf } from '../../src/lib/site/language-content'

describe('the texts of a language that is still being translated (task 26.1)', () => {
  const english = { Common: { yes: 'Yes', no: 'No' }, Other: { title: 'Title' } }

  it('are its own where it wrote them and the fallback’s everywhere else, at any depth', () => {
    expect(withFallback(english, { Common: { yes: 'Oui' } })).toEqual({
      Common: { yes: 'Oui', no: 'No' },
      Other: { title: 'Title' }
    })
  })

  it('are the fallback’s when the language wrote none, and change nothing they were given', () => {
    const own = { Common: { no: 'Non' } }

    expect(withFallback(english, {})).toEqual(english)
    expect(withFallback(english, own)).toEqual({ Common: { yes: 'Yes', no: 'Non' }, Other: { title: 'Title' } })
    expect(english.Common.no).toBe('No')
  })

  it('are a whole text where the language wrote one the fallback has as a tree, or the other way', () => {
    expect(withFallback({ a: { b: 'x' } }, { a: 'plain' } as never)).toEqual({ a: 'plain' })
  })
})

describe('the content of a page in French, German or Polish (tasks 26.2, 26.3 and 26.4; each wrote its own after task 26.1 left it English)', () => {
  it('is German’s own, written by task 26.3: the docs, the legal pages, the sample posts and the catalog', () => {
    expect(Object.keys(contentOf('de')?.docs ?? {}).sort()).toEqual([...DOC_PAGES].sort())
    expect(Object.keys(contentOf('de')?.legal ?? {}).sort()).toEqual(['cookies', 'privacy', 'terms'])
    expect(Object.keys(contentOf('de')?.samples ?? {}).sort()).toEqual(['news', 'prices', 'tickets'])
    expect(docContent('criteria', 'de').title).not.toBe(docContent('criteria', 'en').title)
    expect(legalContent('terms', 'de').version).toBe(legalContent('terms', 'uk').version)
    expect(legalContent('terms', 'de').lead).toContain('gilt die ukrainische')
    expect(samplePostOf('news', 'de').body).not.toBe(samplePostOf('news', 'en').body)
    const entry = contentEntryOf('social-project')
    expect(contentNameOf(entry, 'de')).not.toBe(contentNameOf(entry, 'en'))
    expect(contentDescriptionOf(entry, 'de')).not.toBe(contentDescriptionOf(entry, 'en'))
  })

  it('is each written language’s own where it has files, and nothing is held for them here', () => {
    expect(contentOf('uk')).toBeUndefined()
    expect(contentNameOf(contentEntryOf('social-project'), 'uk')).not.toBe(
      contentNameOf(contentEntryOf('social-project'), 'en')
    )
  })

  it('shows a text that an admin wrote in no language of the reader’s as English, then Ukrainian', () => {
    expect(inLanguage({ uk: 'Привіт', en: 'Hello' }, 'fr')).toBe('Hello')
    expect(inLanguage({ uk: 'Привіт', en: '' }, 'pl')).toBe('Привіт')
    expect(inLanguage({ uk: '', en: '' }, 'de')).toBe('')
  })
})
