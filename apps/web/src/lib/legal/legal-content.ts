import { LEGAL_DOCUMENT, type LegalDocument } from '@quaerentor/contracts'
import { z } from 'zod'
import type { Locale } from '@/i18n/locales'
import privacyEn from '@/content/legal/privacy.en.json'
import privacyUk from '@/content/legal/privacy.uk.json'
import termsEn from '@/content/legal/terms.en.json'
import termsUk from '@/content/legal/terms.uk.json'

const text = z.string().trim().min(1)

const legalContentSchema = z.object({
  /** The version of the text: the day it took effect, the same as the contract's version of the page. */
  version: text,
  title: text,
  lead: text,
  sections: z
    .array(
      z.object({
        heading: text,
        paragraphs: z.array(text).optional(),
        items: z.array(text).optional()
      })
    )
    .min(1)
})

/** A legal page's text in one language. */
export type LegalContent = z.infer<typeof legalContentSchema>

const FILES: Readonly<Record<LegalDocument, Readonly<Record<Locale, unknown>>>> = {
  [LEGAL_DOCUMENT.Terms]: { uk: termsUk, en: termsEn },
  [LEGAL_DOCUMENT.Privacy]: { uk: privacyUk, en: privacyEn }
}

/** Checks a content file's data; a malformed text fails the unit test and the build, never the page. */
export const parseLegalContent = (raw: unknown): LegalContent => legalContentSchema.parse(raw)

/** The text of a legal page in a language, from `src/content/legal`, which a pull request edits together with the version in the contracts. */
export const legalContent = (document: LegalDocument, locale: Locale): LegalContent =>
  parseLegalContent(FILES[document][locale])
