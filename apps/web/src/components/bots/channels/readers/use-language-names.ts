import type { ReaderLanguageCode } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'

/** The name of a language, for the line that says a reader's messages are in another language than the bot's posts. */
export function useLanguageNames(): (code: ReaderLanguageCode) => string {
  const t = useTranslations('AdminReaders')
  return (code) => t(`languages.${code}`)
}
