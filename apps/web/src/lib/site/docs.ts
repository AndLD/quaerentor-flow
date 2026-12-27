import { z } from 'zod'
import type { Locale } from '@/i18n/locales'
import botsLibraryEn from '@/content/docs/bots-library.en.json'
import botsLibraryRu from '@/content/docs/bots-library.ru.json'
import botsLibraryUk from '@/content/docs/bots-library.uk.json'
import channelsEn from '@/content/docs/channels.en.json'
import channelsRu from '@/content/docs/channels.ru.json'
import channelsUk from '@/content/docs/channels.uk.json'
import criteriaEn from '@/content/docs/criteria.en.json'
import criteriaRu from '@/content/docs/criteria.ru.json'
import criteriaUk from '@/content/docs/criteria.uk.json'
import sharingEn from '@/content/docs/sharing.en.json'
import sharingRu from '@/content/docs/sharing.ru.json'
import sharingUk from '@/content/docs/sharing.uk.json'
import setUpEn from '@/content/docs/set-up-a-bot.en.json'
import setUpRu from '@/content/docs/set-up-a-bot.ru.json'
import setUpUk from '@/content/docs/set-up-a-bot.uk.json'
import templateEn from '@/content/docs/template.en.json'
import templateRu from '@/content/docs/template.ru.json'
import templateUk from '@/content/docs/template.uk.json'
import { DOC_PAGES } from './doc-pages'
import { contentOf } from './language-content'

export { DOC_PAGES }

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

/** The content files of the languages written here, with English always; French, German and Polish are in `language-content`. */
const FILES: Readonly<Record<DocPage, Readonly<Partial<Record<Locale, unknown>>> & { readonly en: unknown }>> = {
  'set-up-a-bot': { uk: setUpUk, en: setUpEn, ru: setUpRu },
  criteria: { uk: criteriaUk, en: criteriaEn, ru: criteriaRu },
  template: { uk: templateUk, en: templateEn, ru: templateRu },
  channels: { uk: channelsUk, en: channelsEn, ru: channelsRu },
  sharing: { uk: sharingUk, en: sharingEn, ru: sharingRu },
  'bots-library': { uk: botsLibraryUk, en: botsLibraryEn, ru: botsLibraryRu }
}

/** Checks a content file's data; a malformed text fails the unit test and the build, never the page. */
export const parseDocContent = (raw: unknown): DocContent => docContentSchema.parse(raw)

export const isDocPage = (slug: string): slug is DocPage => (DOC_PAGES as readonly string[]).includes(slug)

/** The text of a documentation page in a language. */
export const docContent = (page: DocPage, locale: Locale): DocContent =>
  parseDocContent(contentOf(locale)?.docs[page] ?? FILES[page][locale] ?? FILES[page].en)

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
  source.replace(LINK, (whole: string, words: string, slug: string, offset: number) => {
    if (!isDocPage(slug)) return whole
    if (offset > last) pieces.push({ text: source.slice(last, offset), page: null })
    pieces.push({ text: words, page: slug })
    last = offset + whole.length
    return whole
  })
  if (last < source.length) pieces.push({ text: source.slice(last), page: null })
  return pieces
}
