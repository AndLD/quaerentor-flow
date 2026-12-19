/** The languages of the website; the first is the default (record 0007). */
export const LOCALES = ['uk', 'en'] as const

export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'uk'

/** What each language calls itself, as the switch and the settings name it in every language. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { uk: 'Українська', en: 'English' }
