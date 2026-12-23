'use client'

import type { TopicBreakdown } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { type BreakdownFigures, totalOf } from '@/lib/runs/breakdown-total'

/** The counts of a breakdown, in the order a run drops candidates. */
const COUNTS = ['found', 'sameLinks', 'outOfScope', 'excluded', 'unjudged', 'kept', 'sameEvents', 'taken'] as const

/**
 * What became of the candidates that the search found, and what each count means: the total of the run, always open, and the counts of each
 * topic behind a button (I-135).
 */
export function BreakdownCard({ topics }: { topics: TopicBreakdown[] }): JSX.Element {
  const t = useTranslations('Runs.breakdown')
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {topics.length === 0 ? (
        <p>{t('none')}</p>
      ) : (
        <>
          <Figures name={t('total')} figures={totalOf(topics)} />
          <ByTopic topics={topics} />
          <details className="text-sm">
            <summary className="min-h-6 cursor-pointer font-medium">{t('help')}</summary>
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

/** The counts of each topic, opened and closed by a button. */
function ByTopic({ topics }: { topics: TopicBreakdown[] }): JSX.Element {
  const t = useTranslations('Runs.breakdown')
  const [opened, setOpened] = useState(false)
  const id = useId()
  return (
    <div className="grid gap-4">
      <Button
        variant="outline"
        size="sm"
        aria-expanded={opened}
        aria-controls={id}
        onClick={() => {
          setOpened(!opened)
        }}
      >
        {t(opened ? 'hideTopics' : 'showTopics', { count: topics.length })}
      </Button>
      <div id={id} hidden={!opened} className="grid gap-4">
        {topics.map((topic) => (
          <Figures key={`${topic.topicId}/${topic.partId ?? ''}`} name={topic.name} figures={topic} />
        ))}
      </div>
    </div>
  )
}

function Figures({ name, figures }: { name: string; figures: BreakdownFigures }): JSX.Element {
  const t = useTranslations('Runs.breakdown')
  const groups = figures.byGroup.map(({ group, count }) => `${group ?? t('fixedItems')} ${String(count)}`)
  const sources = figures.bySource.map(({ source, count }) => `${source} ${String(count)}`)
  return (
    <section aria-label={name} className="grid gap-2">
      <h3 data-selectable className="font-semibold break-words">
        {name}
      </h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        {COUNTS.map((count) => (
          <div key={count} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{t(`count.${count}`)}</dt>
            <dd className="font-medium">{figures[count]}</dd>
          </div>
        ))}
      </dl>
      {groups.length > 0 && <p className="text-sm break-words">{t('byGroup', { groups: groups.join(', ') })}</p>}
      {sources.length > 0 && <p className="text-sm break-words">{t('bySource', { sources: sources.join(', ') })}</p>}
    </section>
  )
}
