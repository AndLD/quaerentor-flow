import type { KeptCandidate } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { FoldedCard } from '@/components/settings/folded-card'

/** The items that the selection kept, the most important first, with what the grouping by event did to each; folded, under a heading that counts them. */
export function KeptCard({ kept }: { kept: KeptCandidate[] }): JSX.Element {
  const t = useTranslations('Runs.kept')
  const byImportance = [...kept].sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0))
  return (
    <FoldedCard title={t('title')} size={t('size', { count: kept.length })} lead={t('lead')}>
      {kept.length === 0 ? (
        <p>{t('none')}</p>
      ) : (
        <ul className="grid gap-4">
          {byImportance.map(({ link, title, source, fate, topic, importance, widerOnly }) => (
            <li key={link} data-selectable className="grid gap-1">
              <a href={link} target="_blank" rel="noreferrer" className="font-medium break-words underline">
                {title}
              </a>
              <p className="text-sm text-muted-foreground break-words">
                {[
                  source,
                  topic,
                  importance === undefined ? undefined : t('importance', { importance }),
                  t(`fate.${fate}`),
                  widerOnly === true ? t('widerOnly') : undefined
                ]
                  .filter((part) => part !== undefined)
                  .join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </FoldedCard>
  )
}
