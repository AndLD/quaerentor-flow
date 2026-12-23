import { z } from 'zod'
import type { Locale } from '@/i18n/locales'
import channelsEn from '@/content/docs/channels.en.json'
import channelsUk from '@/content/docs/channels.uk.json'
import criteriaEn from '@/content/docs/criteria.en.json'
import criteriaUk from '@/content/docs/criteria.uk.json'
import setUpEn from '@/content/docs/set-up-a-bot.en.json'
import setUpUk from '@/content/docs/set-up-a-bot.uk.json'
import templateEn from '@/content/docs/template.en.json'
import templateUk from '@/content/docs/template.uk.json'

/** The pages of the documentation (task 14.4), in the order a reader follows them; each is a content file per language in `src/content/docs`. */
export const DOC_PAGES = ['set-up-a-bot', 'criteria', 'template', 'channels'] as const

export type DocPage = (typeof DOC_PAGES)[number]

const text = z.string().trim().min(1)

const docContentSchema = z.object({
  title: text,
  /** What the index of the documentation says under the title. */
  summary: text,
  lead: text,
  sections: z
    .array(
      z.object({
        heading: text,
        paragraphs: z.array(text).optional(),
        /** Numbered steps, shown before the bullets. */
        steps: z.array(text).optional(),
        items: z.array(text).optional(),
        /** Paragraphs after the steps and the bullets. */
        closing: z.array(text).optional()
      })
    )
    .min(1)
})

/** A page of the documentation in one language. A text may link to another page of it as `[words](/docs/criteria)`. */
export type DocContent = z.infer<typeof docContentSchema>

const FILES: Readonly<Record<DocPage, Readonly<Record<Locale, unknown>>>> = {
  'set-up-a-bot': { uk: setUpUk, en: setUpEn },
  criteria: { uk: criteriaUk, en: criteriaEn },
  template: { uk: templateUk, en: templateEn },
  channels: { uk: channelsUk, en: channelsEn }
}

/** Checks a content file's data; a malformed text fails the unit test and the build, never the page. */
export const parseDocContent = (raw: unknown): DocContent => docContentSchema.parse(raw)

export const isDocPage = (slug: string): slug is DocPage => (DOC_PAGES as readonly string[]).includes(slug)

/** The text of a documentation page in a language. */
export const docContent = (page: DocPage, locale: Locale): DocContent => parseDocContent(FILES[page][locale])

/** The pages around one, for the links at its foot: `null` at either end of the order. */
export function neighbours(page: DocPage): { previous: DocPage | null; next: DocPage | null } {
  const index = DOC_PAGES.indexOf(page)
  return { previous: DOC_PAGES[index - 1] ?? null, next: DOC_PAGES[index + 1] ?? null }
}

/** A piece of a text: words, or a link to another page of the documentation. */
export type DocPiece = { text: string; page: DocPage | null }

const LINK = /\[([^\]]+)\]\(\/docs\/([a-z-]+)\)/g

/** Splits a text at its links to pages of the documentation; a link to a page that does not exist stays as words. */
export function docPieces(source: string): DocPiece[] {
  const pieces: DocPiece[] = []
  let last = 0
  for (const match of source.matchAll(LINK)) {
    const [whole, words, slug] = match
    if (words === undefined || slug === undefined || !isDocPage(slug)) continue
    if (match.index > last) pieces.push({ text: source.slice(last, match.index), page: null })
    pieces.push({ text: words, page: slug })
    last = match.index + whole.length
  }
  if (last < source.length) pieces.push({ text: source.slice(last), page: null })
  return pieces
}
