import type { TopicBreakdown } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** The counts of a breakdown, in the order a run drops candidates. */
const COUNTS = ['found', 'sameLinks', 'outOfScope', 'excluded', 'unjudged', 'kept', 'sameEvents', 'taken'] as const

/** What became of the candidates that the search of each topic found, and what each count means. */
export function BreakdownCard({ topics }: { topics: TopicBreakdown[] }): JSX.Element {
  const t = useTranslations('Runs.breakdown')
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {topics.length === 0 ? (
        <p>{t('none')}</p>
      ) : (
        <>
          {topics.map((topic) => (
            <Topic key={`${topic.topicId}/${topic.partId ?? ''}`} topic={topic} />
          ))}
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">{t('help')}</summary>
            <dl className="mt-2 grid gap-2">
              {COUNTS.map((count) => (
                <div key={count}>
                  <dt className="font-medium">{t(`count.${count}`)}</dt>
                  <dd className="text-muted-foreground">{t(`about.${count}`)}</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </SettingsCard>
  )
}

function Topic({ topic }: { topic: TopicBreakdown }): JSX.Element {
  const t = useTranslations('Runs.breakdown')
  const groups = topic.byGroup.map(({ group, count }) => `${group ?? t('fixedItems')} ${String(count)}`)
  const sources = topic.bySource.map(({ source, count }) => `${source} ${String(count)}`)
  return (
    <section aria-label={topic.name} className="grid gap-2">
      <h3 data-selectable className="font-semibold break-words">
        {topic.name}
      </h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        {COUNTS.map((count) => (
          <div key={count} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{t(`count.${count}`)}</dt>
            <dd className="font-medium">{topic[count]}</dd>
          </div>
        ))}
      </dl>
      {groups.length > 0 && <p className="text-sm break-words">{t('byGroup', { groups: groups.join(', ') })}</p>}
      {sources.length > 0 && <p className="text-sm break-words">{t('bySource', { sources: sources.join(', ') })}</p>}
    </section>
  )
}
