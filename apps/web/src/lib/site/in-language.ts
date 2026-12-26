import { ASKED_SITE_LANGUAGES, textInLanguage } from '@quaerentor/contracts'
import type { Locale } from '@/i18n/locales'

/**
 * A text of the content in each language: Ukrainian and English always, and each of the others only where it was written, since content saved
 * before a language was added has none (I-91, 26.5).
 */
export interface TextInLanguages {
  readonly uk: string
  readonly en: string
  readonly ru?: string | undefined
  readonly fr?: string | undefined
  readonly de?: string | undefined
  readonly pl?: string | undefined
}

/** The text in the page's language, else in the one order of the service for a language with none (the contracts' `textInLanguage`), else in Ukrainian, the first version: a page never shows an empty text for a language that nobody wrote. */
export const inLanguage = (texts: TextInLanguages, locale: Locale): string => textInLanguage(texts, locale) ?? texts.uk

/**
 * The texts with the languages that are not asked for dropped when they are blank, as an editor leaves them: the API takes a language that is
 * written, or none. A text that holds only spaces is blank, and a language that holds a text is sent as typed.
 */
export function withoutBlankOptional<T extends TextInLanguages>(texts: T): T {
  return Object.fromEntries(
    Object.entries(texts).filter(
      ([language, text]) =>
        ASKED_SITE_LANGUAGES.some((asked) => asked === language) || (typeof text === 'string' && text.trim() !== '')
    )
  ) as unknown as T
}
