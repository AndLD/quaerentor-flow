import de from '../messages/de.json'
import en from '../messages/en.json'
import fr from '../messages/fr.json'
import pl from '../messages/pl.json'
import ru from '../messages/ru.json'
import uk from '../messages/uk.json'
import type { Locale } from './locales'
import { type PartialTexts, withFallback } from './with-fallback'

export type Messages = typeof uk

/**
 * The texts of each language. Ukrainian, English and Russian hold every text: a key that one of them lacks fails the typecheck here (record 0007).
 * French, German and Polish each hold every text too, in their files (`fr.json`, `de.json`, `pl.json`), as a test of the parity holds. The English
 * fallback below is for a language added later, whose file is written part by part while it is in `PREVIEW_LANGUAGES`.
 */
export const messages: Readonly<Record<Locale, Messages>> = {
  uk,
  en,
  ru,
  fr: withFallback<Messages>(en, fr satisfies PartialTexts<Messages>),
  de: withFallback<Messages>(en, de satisfies PartialTexts<Messages>),
  pl: withFallback<Messages>(en, pl satisfies PartialTexts<Messages>)
}

/** The texts as each language wrote them, with no fallback: what the check of the messages' parity reads. */
export const written: Readonly<Record<Locale, PartialTexts<Messages>>> = { uk, en, ru, fr, de, pl }
