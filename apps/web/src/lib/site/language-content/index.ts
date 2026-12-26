import type { Locale } from '@/i18n/locales'
import { FRENCH_CONTENT } from './fr'
import { GERMAN_CONTENT } from './de'
import { POLISH_CONTENT } from './pl'
import type { LanguageContent } from './types'

export type { LanguageContent } from './types'

const NEW_LANGUAGES = {
  fr: FRENCH_CONTENT,
  de: GERMAN_CONTENT,
  pl: POLISH_CONTENT
} as const satisfies Readonly<Partial<Record<Locale, LanguageContent>>>

/** What a language has written besides its messages; nothing for the languages whose content lives in the files named in `types.ts`. */
export const contentOf = (locale: Locale): LanguageContent | undefined =>
  (NEW_LANGUAGES as Readonly<Partial<Record<Locale, LanguageContent>>>)[locale]

/** The languages whose content is where each kind of it lives, not in a file of this folder: a table there is typed by these. */
export type LanguageOfOlderContent = Exclude<Locale, keyof typeof NEW_LANGUAGES>

/** The language of the older tables to read for a locale: its own, else English, which a locale of this folder has only when its file lacks a text. */
export const olderLanguageOf = (locale: Locale): LanguageOfOlderContent =>
  locale === 'fr' || locale === 'de' || locale === 'pl' ? 'en' : locale
