import type { ContentKey, LegalDocument } from '@quaerentor/contracts'
import type { Locale } from '@/i18n/locales'
import type { DocPage } from '../docs'
import type { EXAMPLE_SUBJECTS } from '../pages'
import { FRENCH_CONTENT } from './fr'
import { GERMAN_CONTENT } from './de'
import { POLISH_CONTENT } from './pl'

/**
 * What a language of the website holds besides its messages (`src/messages`): the pages of the documentation, the legal pages, the sample posts of
 * the landing page and the names of the content that an admin can hide. Ukrainian, English and Russian hold theirs where each of those lives
 * (`docs.ts`, `legal-content.ts`, `sample-posts.json`, `content-catalog.ts`). French, German and Polish each have a file here, written by tasks 26.2,
 * 26.3 and 26.4, and nothing in it is a text of another language: what a language has not written is English (task 26.1).
 */
export interface LanguageContent {
  /** The content file of a page of the documentation, as `docs.ts` checks it. */
  readonly docs: Readonly<Partial<Record<DocPage, unknown>>>
  /** The content file of a legal page, as `legal-content.ts` checks it: the same version as the Ukrainian one, saying that the Ukrainian counts. */
  readonly legal: Readonly<Partial<Record<LegalDocument, unknown>>>
  /** The sample post of each example of the landing page, from the operator's command `landing-sample`. */
  readonly samples: Readonly<
    Partial<Record<(typeof EXAMPLE_SUBJECTS)[number], { readonly madeAt: string; readonly body: string }>>
  >
  /** The name and the description, in the admin area, of the content that an admin can hide. */
  readonly catalog: Readonly<Partial<Record<ContentKey, { readonly name: string; readonly description: string }>>>
}

const NEW_LANGUAGES: Readonly<Partial<Record<Locale, LanguageContent>>> = {
  fr: FRENCH_CONTENT,
  de: GERMAN_CONTENT,
  pl: POLISH_CONTENT
}

/** What a language has written besides its messages; nothing for the languages whose content lives in the files named above. */
export const contentOf = (locale: Locale): LanguageContent | undefined => NEW_LANGUAGES[locale]
