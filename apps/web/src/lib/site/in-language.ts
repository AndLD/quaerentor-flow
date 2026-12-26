import { textInLanguage } from '@quaerentor/contracts'
import type { Locale } from '@/i18n/locales'

/** A text of the content in each language: Russian only where it was written, since content saved before the third language has none (I-91). */
export interface TextInLanguages {
  readonly uk: string
  readonly en: string
  readonly ru?: string | undefined
}

/** The text in the page's language, else in the one order of the service for a language with none (the contracts' `textInLanguage`), else in Ukrainian, the first version: a page never shows an empty text for a language that nobody wrote. */
export const inLanguage = (texts: TextInLanguages, locale: Locale): string => textInLanguage(texts, locale) ?? texts.uk

/** The texts with Russian dropped when it is blank, as an editor leaves it: the API takes a language that is written, or none. */
export function withoutBlankRussian<T extends TextInLanguages>({ ru, ...rest }: T): Omit<T, 'ru'> & { ru?: string } {
  return ru === undefined || ru.trim() === '' ? rest : { ...rest, ru }
}
