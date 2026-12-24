import type { BotLanguage } from '@quaerentor/contracts'

/**
 * The languages of the website; the first is the default (record 0007). The list is the contracts' one for an account and for a bot's posts, so
 * that a language the website offers is never one a bot refuses: the typecheck fails where they differ.
 */
export const LOCALES = ['uk', 'en', 'ru'] as const satisfies readonly BotLanguage[]

export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'uk'

/** The website's language of a name that next-intl or an account gives: the default when it is none of ours. */
export const localeOf = (name: string): Locale => LOCALES.find((known) => known === name) ?? DEFAULT_LOCALE

/** What each language calls itself, in the switch, the settings and the list where a bot's user picks the language of its posts, the same in every language. */
export const LOCALE_NAMES: Readonly<Record<BotLanguage, string>> = { uk: 'Українська', en: 'English', ru: 'Русский' }
