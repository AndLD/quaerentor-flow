import {
  CHANGE_KIND,
  CHANGE_OFF,
  type ConfigurationChange,
  DIGEST_CHANNEL,
  type SourceKind
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** The changes between two settings of a bot, each as a line in plain words (task 21.15): never a comparison of code. */
export function ChangeList({
  changes,
  label
}: {
  changes: readonly ConfigurationChange[]
  label: string
}): JSX.Element {
  const t = useTranslations('Bots.draft')
  const value = (kind: ConfigurationChange['kind'], text: string | undefined): string => {
    if (text === undefined) return ''
    if (kind === CHANGE_KIND.Retention) return text === CHANGE_OFF ? t('off') : t('days', { count: Number(text) })
    if (kind === CHANGE_KIND.TopicItemLimit && text === CHANGE_OFF) return t('noLimit')
    if (kind === CHANGE_KIND.Review) return text === CHANGE_OFF ? t('off') : t('on')
    return text
  }
  const subject = ({ kind, subject: text }: ConfigurationChange): string => {
    if (text === undefined) return ''
    if (kind === CHANGE_KIND.SourceAdded || kind === CHANGE_KIND.SourceRemoved || kind === CHANGE_KIND.SourceChanged) {
      return t(`sourceKind.${text as SourceKind}`)
    }
    return kind === CHANGE_KIND.TemplateChanged && text === DIGEST_CHANNEL ? t('digest') : text
  }
  return (
    <ul aria-label={label} className="grid gap-1 text-sm">
      {changes.map((change, index) => (
        <li key={index} className="wrap-anywhere" data-testid="draft-change">
          {t(`change.${change.kind}`, {
            subject: subject(change),
            from: value(change.kind, change.from),
            to: value(change.kind, change.to)
          })}
        </li>
      ))}
    </ul>
  )
}
