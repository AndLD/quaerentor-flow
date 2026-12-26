import { type Locale } from '@/i18n/locales'

const DATE_LOCALE: Readonly<Record<Locale, string>> = {
  uk: 'uk-UA',
  en: 'en-GB',
  ru: 'ru-RU',
  fr: 'fr-FR',
  de: 'de-DE',
  pl: 'pl-PL'
}

/** A day of the public pages, written in the reader's language; the public view tells days only, at their start in UTC, so no zone moves one. */
export const dayText = (iso: string, locale: Locale): string =>
  new Intl.DateTimeFormat(DATE_LOCALE[locale], { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso))
