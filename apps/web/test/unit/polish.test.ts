import { CONTENT_KEY, LEGAL_DOCUMENTS, LEGAL_VERSIONS } from '@quaerentor/contracts'
import { searchEmoji } from '../../src/lib/emoji/emoji-list'
import { messages, written } from '../../src/i18n/messages'
import { contentOf } from '../../src/lib/site/language-content'
import { contentDescriptionOf, contentEntryOf, contentNameOf } from '../../src/lib/site/content-catalog'
import { DOC_PAGES, docContent } from '../../src/lib/site/docs'
import { legalContent, ownLegalContent } from '../../src/lib/legal/legal-content'
import { EXAMPLE_SUBJECTS } from '../../src/lib/site/pages'
import { samplePostOf } from '../../src/lib/site/sample-posts'

type Texts = Record<string, string>

function flat(value: unknown, path = '', into: Texts = {}): Texts {
  if (typeof value === 'string') into[path] = value
  else if (typeof value === 'object' && value !== null)
    for (const [key, child] of Object.entries(value)) flat(child, path === '' ? key : `${path}.${key}`, into)
  return into
}

const ukrainian = flat(written.uk)
const english = flat(written.en)
const polish = flat(written.pl)

/** Texts that Polish writes as English does: names, units and words that both languages share. */
const SAME_AS_ENGLISH = new Set([
  'AdminBilling.columns.plan',
  'AdminBilling.planLabel',
  // The word of a status, and the name of Sentry, which Polish writes as English does (task 18.4)
  'AdminSupport.statusLabel',
  'AdminSupport.report.statusTitle',
  'AdminSupport.incident.sentry',
  'Finder.entries.cabinet-settings-telegram.name',
  'Finder.entries.cabinet-bot-channels-digest.name',
  'Finder.entries.cabinet-bot-post.name',
  'Common.appName',
  'Common.menu',
  'Site.nav.menu',
  'Landing.plans.plus.title',
  // The name of the plan on the page of test payments (17.15)
  'AdminTestPayments.plans.plus',
  'AdminUsers.columns.plan',
  'AdminUsers.columns.admin',
  'Site.footer',
  'AdminUsers.plan',
  'AdminDefaults.plans.plan',
  'AdminUsers.givePlan.title',
  'AdminUsers.givePlan.plan',
  'AdminMaintenance.status',
  'AdminEmails.columns.status',
  'AdminEmails.statusLabel',
  'AdminDataRequests.columns.problem',
  'AdminOutsideSources.names.google-news',
  'AdminOutsideSources.names.bing-news',
  'AdminDefaults.search.googleNews.name',
  'AdminDefaults.search.bingNews.name',
  'AdminDashboard.usage.limitLine',
  'AdminDashboard.services.names.runner',
  'Runs.review.tool.spoiler',
  'Runs.review.tool.link',
  'Guide.real.post.name',
  'NotificationSettings.telegram',
  'Bots.criteria.source.google-news-rss',
  'Bots.draft.sourceKind.google-news-rss',
  'PublicBot.settings.search.kind.google-news-rss',
  'Bots.criteria.source.bing-news-rss',
  'Bots.draft.sourceKind.bing-news-rss',
  'PublicBot.settings.search.kind.bing-news-rss'
])

describe('the Polish messages (task 26.4)', () => {
  it('hold every text that Ukrainian holds, and none that it does not', () => {
    expect(Object.keys(ukrainian).filter((key) => polish[key] === undefined)).toEqual([])
    expect(Object.keys(polish).filter((key) => ukrainian[key] === undefined)).toEqual([])
  })

  it('make the Polish of the page what the visitor reads: no key falls back to English', () => {
    expect(flat(messages.pl)).toEqual(polish)
  })

  it('hold no text that is left in English, but the names and the words that the two languages share', () => {
    const left = Object.keys(polish).filter(
      (key) =>
        polish[key] === english[key] &&
        /[A-Za-z]{4}/.test((polish[key] ?? '').replace(/\{[^}]*\}/g, '')) &&
        !SAME_AS_ENGLISH.has(key)
    )
    expect(left).toEqual([])
  })

  it('write the plural of a count in the four forms of Polish: one, few, many and other', () => {
    const plurals = Object.entries(polish).filter(([, text]) => /,\s*plural\s*,/.test(text))
    expect(plurals.length).toBeGreaterThan(50)
    const missing = plurals.filter(
      ([, text]) => !['one', 'few', 'many', 'other'].every((form) => text.includes(`${form} {`))
    )
    expect(missing.map(([key]) => key)).toEqual([])
  })

  it('hold the words that joined late: the videos, the languages, the sources of a public bot and the optional texts', () => {
    for (const key of [
      'AdminWebsite.videos.title',
      'Errors.fileRefused',
      'Landing.intro.play',
      'AdminLanguages.label',
      'AdminLanguages.empty',
      'AdminLanguages.optional',
      'PublicBot.settings.sourcesMore',
      'AdminNotices.field',
      'AdminNotices.optionalHint',
      'AdminLegal.editor.optionalLanguage'
    ])
      expect(polish[key]).toBeDefined()
    expect(polish['PublicBot.settings.sourcesMore']).toBe(
      '+ jeszcze {count} {count, plural, one {źródło} few {źródła} many {źródeł} other {źródła}}'
    )
  })
})

describe('the pages that Polish holds besides its messages (task 26.4)', () => {
  it.each(DOC_PAGES)('has the page %s of the documentation, with the sections of the Ukrainian one', (page) => {
    expect(contentOf('pl')?.docs[page]).toBeDefined()
    const shape = (locale: 'uk' | 'pl'): number[][] =>
      docContent(page, locale).sections.map(({ paragraphs = [], steps = [], items = [], closing = [] }) => [
        paragraphs.length,
        steps.length,
        items.length,
        closing.length
      ])
    expect(shape('pl')).toEqual(shape('uk'))
    expect(docContent(page, 'pl').title).not.toEqual(docContent(page, 'en').title)
  })

  it.each(LEGAL_DOCUMENTS)(
    'has the legal page %s, of the version of the Ukrainian one, which says that the Ukrainian counts',
    (document) => {
      const own = ownLegalContent(document, 'pl')
      expect(own).toBeDefined()
      expect(own?.version).toBe(LEGAL_VERSIONS[document])
      expect(own?.lead).toMatch(/^To jest tłumaczenie\. Jeśli wersje się różnią, obowiązuje ukraińska\./)
      const shape = (locale: 'uk' | 'pl'): number[][] =>
        legalContent(document, locale).sections.map(({ paragraphs = [], items = [] }) => [
          paragraphs.length,
          items.length
        ])
      expect(shape('pl')).toEqual(shape('uk'))
    }
  )

  it('keeps in the legal pages what the specification holds: Gemini, the countries and the paid project', () => {
    const terms = JSON.stringify(legalContent('terms', 'pl'))
    const privacy = JSON.stringify(legalContent('privacy', 'pl'))
    expect(terms).toMatch(/Gemini/)
    expect(terms).toMatch(/Szwajcarii/)
    expect(terms).toMatch(/płatnego projektu/)
    expect(privacy).toMatch(/Szwajcarii/)
    expect(privacy).toContain('30')
  })

  it.each(EXAMPLE_SUBJECTS)('has the sample post of %s, with the links of the Ukrainian one', (subject) => {
    const linksOf = (body: string): string[] => [...body.matchAll(/href="([^"]+)"/g)].map(([, link]) => link ?? '')
    const own = contentOf('pl')?.samples[subject]
    expect(own).toBeDefined()
    expect(samplePostOf(subject, 'pl')).toEqual(own)
    expect(linksOf(own?.body ?? '')).toEqual(linksOf(samplePostOf(subject, 'uk').body))
    expect(own?.body).not.toMatch(/<(?!\/?(b|i|u|a|code|blockquote)\b)/)
  })

  it.each(Object.values(CONTENT_KEY))('names the content %s in Polish for the admin area', (key) => {
    const entry = contentEntryOf(key)
    expect(contentNameOf(entry, 'pl')).not.toEqual(contentNameOf(entry, 'en'))
    expect(contentDescriptionOf(entry, 'pl')).not.toEqual(contentDescriptionOf(entry, 'en'))
  })
})

describe('the names of the emoji in Polish (task 26.4)', () => {
  const groups = [
    {
      key: 'animals-nature',
      name: 'Zwierzęta i natura',
      emoji: [{ emoji: '🐢', name: 'żółw', words: 'zwierzę gad skorupa', tones: [] }]
    }
  ]

  it('are found by a word typed with or without the Polish letters', () => {
    expect(searchEmoji(groups, 'żółw').map((entry) => entry.emoji)).toEqual(['🐢'])
    expect(searchEmoji(groups, 'zolw').map((entry) => entry.emoji)).toEqual(['🐢'])
    expect(searchEmoji(groups, 'ZWIERZE').map((entry) => entry.emoji)).toEqual(['🐢'])
  })
})
