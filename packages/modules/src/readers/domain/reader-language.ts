/** The languages of what the service's bot says to a reader: those of the service (the contracts' `BotLanguage`, which a domain does not import). */
export const READER_LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const
export type ReaderLanguage = (typeof READER_LANGUAGES)[number]

/** The language of a Telegram `language_code` (`uk`, `ru-RU`) or of an account's `language`, among the service's, else English. */
export const readerLanguageOf = (code: string | null | undefined): ReaderLanguage =>
  READER_LANGUAGES.find((language) => code?.toLowerCase().startsWith(language) === true) ?? 'en'

export const isReaderLanguage = (language: string): language is ReaderLanguage =>
  READER_LANGUAGES.some((known) => known === language)
