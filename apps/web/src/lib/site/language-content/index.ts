import type { Locale } from '@/i18n/locales'
import { FRENCH_CONTENT } from './fr'
import { GERMAN_CONTENT } from './de'
import { POLISH_CONTENT } from './pl'
import type { LanguageContent } from './types'

export type { LanguageContent } from './types'

const NEW_LANGUAGES: Readonly<Partial<Record<Locale, LanguageContent>>> = {
  fr: FRENCH_CONTENT,
  de: GERMAN_CONTENT,
  pl: POLISH_CONTENT
}

/** What a language has written besides its messages; nothing for the languages whose content lives in the files named in `types.ts`. */
export const contentOf = (locale: Locale): LanguageContent | undefined => NEW_LANGUAGES[locale]
