import { type Run, STAGE_STATE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { ReviewRules } from './review-rules'
import { useAskedBy } from './run-summary'
import { useZonedTime } from '@/lib/time/use-zoned-time'

const STAGES = ['search', 'writing', 'publishing'] as const

/** How a run went: what started it, the times it looked at and each of its stages, with why it failed. */
export function RunFacts({
  run,
  timeZone,
  reviewer = 'you'
}: {
  run: Run
  timeZone: string
  /** Who decided a post that waited for review, as the page says it: the viewer, or the bot's user, when an admin looks. */
  reviewer?: 'you' | 'user'
}): JSX.Element {
  const t = useTranslations('Runs')
  const bots = useTranslations('Bots')
  const askedBy = useAskedBy()
  const { time: when } = useZonedTime(timeZone)
  const errors = STAGES.flatMap((stage) => {
    const { error, state } = run.stages[stage]
    return error === undefined || state !== STAGE_STATE.Failed ? [] : [{ stage, error }]
  })
  return (
    <SettingsCard title={t('facts.title')}>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Fact label={t('facts.result')} value={bots(`runState.${run.state}`)} />
        <Fact label={t('facts.started')} value={askedBy(run)} />
        {run.review !== undefined && (
          <ReviewFacts review={run.review} reviewer={reviewer} when={when} timeZone={timeZone} />
        )}
        {run.draft === true && <Fact label={bots('draft.ranWith')} value={bots('draft.ranWithDraft')} />}
        {run.skipReason !== undefined && <Fact label={t('facts.skipped')} value={t(`skipped.${run.skipReason}`)} />}
        {run.timeWindow !== undefined && (
          <Fact
            label={t('facts.window')}
            value={t('facts.between', { from: when(run.timeWindow.from), to: when(run.timeWindow.to) })}
          />
        )}
        {STAGES.map((stage) => (
          <Fact key={stage} label={t(`stage.${stage}`)} value={t(`stageState.${run.stages[stage].state}`)} />
        ))}
      </dl>
      {errors.map(({ stage, error }) => (
        <p key={stage} className="text-sm break-words text-destructive">
          {t('facts.failed', { stage: t(`stage.${stage}`), error })}
        </p>
      ))}
    </SettingsCard>
  )
}

/** What became of a post that waited for review: who published or discarded it and when, and whether its text was changed. */
function ReviewFacts({
  review,
  reviewer,
  when,
  timeZone
}: {
  review: NonNullable<Run['review']>
  reviewer: 'you' | 'user'
  when: (iso: string) => string
  timeZone: string
}): JSX.Element {
  const t = useTranslations('Runs.facts.review')
  const at = review.decidedAt === undefined ? '' : when(review.decidedAt)
  return (
    <>
      <Fact
        label={t('title')}
        value={t(review.state === 'published' && review.byWait ? 'publishedAtEnd' : review.state, {
          who: reviewer,
          when: at,
          until: review.expiresAt === undefined ? '' : when(review.expiresAt)
        })}
      />
      {review.state === 'published' && <Fact label={t('text')} value={t(review.edited ? 'edited' : 'unchanged')} />}
      {/* A post that waits says its rules in its own card */}
      {review.state !== 'waiting' && (
        <div className="sm:col-span-2">
          <ReviewRules review={review} timeZone={timeZone} />
        </div>
      )}
    </>
  )
}

function Fact({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="grid gap-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
