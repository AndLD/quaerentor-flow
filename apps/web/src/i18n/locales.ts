import type { BotLanguage } from '@quaerentor/contracts'

/** The languages of the website; the first is the default (record 0007). */
export const LOCALES = ['uk', 'en'] as const

export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'uk'

/** What each language calls itself, as the switch and the settings name it in every language. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { uk: 'Українська', en: 'English' }

/** What each language of a bot's posts calls itself, in the list where its user picks it (I-92). */
export const BOT_LANGUAGE_NAMES: Readonly<Record<BotLanguage, string>> = {
  uk: 'Українська',
  en: 'English',
  ru: 'Русский'
}
