import {
  baselineEffectiveAt,
  LEGAL_DOCUMENT,
  LEGAL_VERSIONS,
  type LegalDocument,
  legalTextSchema,
  type LegalText
} from '@quaerentor/contracts'
import { z } from 'zod'
import type { Locale } from '@/i18n/locales'
import { contentOf } from '../site/language-content'
import cookiesEn from '@/content/legal/cookies.en.json'
import cookiesRu from '@/content/legal/cookies.ru.json'
import cookiesUk from '@/content/legal/cookies.uk.json'
import privacyEn from '@/content/legal/privacy.en.json'
import privacyRu from '@/content/legal/privacy.ru.json'
import privacyUk from '@/content/legal/privacy.uk.json'
import termsEn from '@/content/legal/terms.en.json'
import termsRu from '@/content/legal/terms.ru.json'
import termsUk from '@/content/legal/terms.uk.json'

const legalContentSchema = legalTextSchema.extend({
  /** The version of the text: the day it took effect, the same as the contract's first version of the page. */
  version: z.string().trim().min(1)
})

/** A legal page's text in one language, as a content file holds it. */
export type LegalContent = z.infer<typeof legalContentSchema>

/** What a legal page shows: the text in the page's language, its version and when that took effect. */
export interface LegalView {
  readonly text: LegalText
  readonly version: string
  readonly effectiveAt: string
}

/** The content files of the languages written here, with English always; French, German and Polish are in `site/language-content`. */
const FILES: Readonly<Record<LegalDocument, Readonly<Partial<Record<Locale, unknown>>> & { readonly en: unknown }>> = {
  [LEGAL_DOCUMENT.Terms]: { uk: termsUk, en: termsEn, ru: termsRu },
  [LEGAL_DOCUMENT.Privacy]: { uk: privacyUk, en: privacyEn, ru: privacyRu },
  [LEGAL_DOCUMENT.Cookies]: { uk: cookiesUk, en: cookiesEn, ru: cookiesRu }
}

/** Checks a content file's data; a malformed text fails the unit test and the build, never the page. */
export const parseLegalContent = (raw: unknown): LegalContent => legalContentSchema.parse(raw)

/** The text of a legal page that a language has of its own in `src/content/legal`; none for a language that has not written it, which shows English. */
export const ownLegalContent = (document: LegalDocument, locale: Locale): LegalContent | undefined => {
  const raw = contentOf(locale)?.legal[document] ?? FILES[document][locale]
  return raw === undefined ? undefined : parseLegalContent(raw)
}

/** The text of a legal page in a language, from `src/content/legal`: the first version of the page, which a pull request edits together with the version in the contracts. */
export const legalContent = (document: LegalDocument, locale: Locale): LegalContent =>
  ownLegalContent(document, locale) ?? parseLegalContent(FILES[document].en)

/** The first version of a page, from its content file: what shows while no admin has published another, and when the API does not answer. */
export const firstLegalView = (document: LegalDocument, locale: Locale): LegalView => {
  const { title, lead, sections } = legalContent(document, locale)
  return {
    text: { title, lead, sections },
    version: LEGAL_VERSIONS[document],
    effectiveAt: baselineEffectiveAt(document)
  }
}
