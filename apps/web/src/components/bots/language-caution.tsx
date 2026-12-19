import { type BotLanguage, foreignLanguageOf } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

// What a form says of the language of the texts that its user writes into posts (I-93): one part for every such field.

/** The line that stands beside the fields: the texts of a post are written in the language of the bot, and nobody translates them. */
export function LanguageHint({ language }: { language: BotLanguage }): JSX.Element {
  const t = useTranslations('Bots.language')
  return <p className="text-sm text-muted-foreground">{t('hint', { language })}</p>
}

/** The caution under a field whose text looks to be in another language than the bot's; it stops no save. */
export function useLanguageCaution(language: BotLanguage): (text: string) => string | undefined {
  const t = useTranslations('Bots.language')
  return (text) => {
    const looks = foreignLanguageOf(text, language)
    return looks === undefined ? undefined : t('caution', { looks, language })
  }
}
