'use client'

import type { BotLanguage } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { LOCALE_NAMES } from '@/i18n/locales'
import { cn } from '@/lib/utils'

/** The id of the tab of a language, which the panel of the editor names as its label. */
export const languageTabId = (editor: string, language: BotLanguage): string => `${editor}-tab-${language}`

/**
 * The languages of an editor as tabs (task 26.5): with six fields for each text an editor stays easy to use at 360 px by showing one language at a
 * time. A tab that is empty says so, by a mark and in words for a screen reader, and the languages that are asked for say that they are. The tabs wrap
 * onto more lines on a narrow screen, so none is cut off and no sideways scroll is needed.
 */
export function LanguageTabs({
  editor,
  languages,
  active,
  asked,
  isEmpty,
  onSelect
}: {
  /** The id of the editor that the tabs belong to: its panel is the element with this id. */
  editor: string
  languages: readonly BotLanguage[]
  active: BotLanguage
  /** The languages whose texts are required: they carry no mark of "optional". */
  asked: readonly BotLanguage[]
  /** Whether a language has no text yet. */
  isEmpty: (language: BotLanguage) => boolean
  onSelect: (language: BotLanguage) => void
}): JSX.Element {
  const t = useTranslations('AdminLanguages')
  return (
    <div role="tablist" aria-label={t('label')} className="flex flex-wrap gap-2">
      {languages.map((language) => {
        const empty = isEmpty(language)
        const selected = language === active
        return (
          <button
            key={language}
            type="button"
            role="tab"
            id={languageTabId(editor, language)}
            aria-selected={selected}
            aria-controls={editor}
            data-testid={`language-tab-${language}`}
            data-empty={empty}
            className={cn(
              'tap-line inline-flex items-center gap-2 rounded-md border px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              selected ? 'border-primary bg-primary/10 font-medium' : 'text-muted-foreground'
            )}
            onClick={() => {
              onSelect(language)
            }}
          >
            {LOCALE_NAMES[language]}
            {!asked.some((known) => known === language) && <span className="sr-only">, {t('optional')}</span>}
            {empty && (
              <>
                <span aria-hidden="true" className="size-2 rounded-full bg-amber-500" />
                <span className="sr-only">, {t('empty')}</span>
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}
