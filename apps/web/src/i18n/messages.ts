import en from '../messages/en.json'
import uk from '../messages/uk.json'
import type { Locale } from './locales'

export type Messages = typeof uk

// A key that one language lacks fails the typecheck here (record 0007)
export const messages = { uk, en } satisfies Record<Locale, Messages>
