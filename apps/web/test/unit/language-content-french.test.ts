import { type EmojiGroup, searchEmoji } from '../../src/lib/emoji/emoji-list'
import { LEGAL_DOCUMENTS, LEGAL_VERSIONS } from '@quaerentor/contracts'
import { CONTENT_CATALOG, contentDescriptionOf, contentNameOf } from '../../src/lib/site/content-catalog'
import { DOC_PAGES } from '../../src/lib/site/doc-pages'
import { docContent } from '../../src/lib/site/docs'
import { EXAMPLE_SUBJECTS } from '../../src/lib/site/pages'
import { samplePostOf } from '../../src/lib/site/sample-posts'
import { legalContent, ownLegalContent } from '../../src/lib/legal/legal-content'

const shape = (value: unknown): string =>
  JSON.stringify(value, (_key: string, part: unknown): unknown => (typeof part === 'string' ? 's' : part))
const links = (value: unknown): string[] =>
  (JSON.stringify(value).match(/\]\(\/docs\/[a-z-]+\)|https?:\/\/[^"\\ <)]+/g) ?? []).sort()
const cyrillic = /\p{Script=Cyrillic}/u

describe('the French content besides the messages (task 26.2)', () => {
  it.each(DOC_PAGES)(
    'has the documentation page %s: as many sections, steps and items as English, the same links, no Cyrillic',
    (page) => {
      const french = docContent(page, 'fr')
      const english = docContent(page, 'en')
      expect(french).not.toEqual(english)
      expect(shape(french)).toBe(shape(english))
      expect(links(french)).toEqual(links(english))
      expect(JSON.stringify(french)).not.toMatch(cyrillic)
    }
  )

  it.each(LEGAL_DOCUMENTS)(
    'has the legal page %s in the version of the contracts, saying that the Ukrainian version counts',
    (document) => {
      const own = ownLegalContent(document, 'fr')
      expect(own?.version).toBe(LEGAL_VERSIONS[document])
      expect(own?.lead).toMatch(/version ukrainienne fait foi/)
      expect(shape(legalContent(document, 'fr'))).toBe(shape(legalContent(document, 'en')))
      expect(JSON.stringify(own)).not.toMatch(cyrillic)
    }
  )

  it.each(EXAMPLE_SUBJECTS)(
    'has the sample post of the example %s, with the day and the sources of the English one',
    (subject) => {
      const french = samplePostOf(subject, 'fr')
      const english = samplePostOf(subject, 'en')
      expect(french.body).not.toBe(english.body)
      expect(french.madeAt).toBe(english.madeAt)
      expect(links(french.body)).toEqual(links(english.body))
      expect(french.body).not.toMatch(cyrillic)
    }
  )

  it.each(CONTENT_CATALOG)('names the content $key in French', (entry) => {
    expect(contentNameOf(entry, 'fr')).not.toBe(contentNameOf(entry, 'en'))
    expect(contentDescriptionOf(entry, 'fr')).not.toBe(contentDescriptionOf(entry, 'en'))
  })

  it('finds an emoji by a French word typed without its accent, and keeps the mark of a Cyrillic letter', () => {
    const smile = { emoji: '😀', name: 'visage rieur', words: 'émoticône très souriant', tones: [] }
    const army = { emoji: '🪖', name: 'шолом', words: 'військовий', tones: [] }
    const groups: EmojiGroup[] = [{ key: 'smileys', name: 'Smileys', emoji: [smile, army] }]
    expect(searchEmoji(groups, 'emoticone')).toEqual([smile])
    expect(searchEmoji(groups, 'TRÈS souriant')).toEqual([smile])
    expect(searchEmoji(groups, 'вiйськовий')).toEqual([])
    expect(searchEmoji(groups, 'військовий')).toEqual([army])
  })
})
