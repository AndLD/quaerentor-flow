import { type BotLanguage, offeredLanguages, WRITTEN_LANGUAGES, type WrittenLanguage } from '@quaerentor/contracts'

/**
 * Every language the code of the website knows, which is the contracts' list for an account and for a bot's posts, so that a language the website
 * offers is never one a bot refuses (record 0007). Each table by language is typed by it: one that lacks a language fails the typecheck.
 */
export type Locale = BotLanguage

/**
 * The languages the website offers, in the order of its switch of the language; the first is the default (record 0007). The languages whose texts
 * are not all there yet are in it only where `NEXT_PUBLIC_PREVIEW_LANGUAGES` is `true` at the build, in the development and the tests (task 26.1).
 */
export const LOCALES: readonly Locale[] = offeredLanguages()

/** The languages whose texts are all there, which a table by language holds whole: the tests of what is written in each loop over these. */
export const WRITTEN_LOCALES: readonly WrittenLanguage[] = WRITTEN_LANGUAGES

export const DEFAULT_LOCALE: Locale = 'uk'

/** The website's language of a name that next-intl or an account gives: the default when it is none of ours. */
export const localeOf = (name: string): Locale => LOCALES.find((known) => known === name) ?? DEFAULT_LOCALE

/** What each language calls itself, in the switch, the settings and the list where a bot's user picks the language of its posts, the same in every language. */
export const LOCALE_NAMES: Readonly<Record<BotLanguage, string>> = {
  uk: 'Українська',
  en: 'English',
  ru: 'Русский',
  fr: 'Français',
  de: 'Deutsch',
  pl: 'Polski'
}
