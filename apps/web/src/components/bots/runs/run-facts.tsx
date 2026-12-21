import { type Run, STAGE_STATE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { useAskedBy } from './run-summary'
import { useRunTime } from './use-run-time'

const STAGES = ['search', 'writing', 'publishing'] as const

/** How a run went: what started it, the times it looked at and each of its stages, with why it failed. */
export function RunFacts({ run, timeZone }: { run: Run; timeZone: string }): JSX.Element {
  const t = useTranslations('Runs')
  const bots = useTranslations('Bots')
  const askedBy = useAskedBy()
  const when = useRunTime(timeZone)
  const errors = STAGES.flatMap((stage) => {
    const { error, state } = run.stages[stage]
    return error === undefined || state !== STAGE_STATE.Failed ? [] : [{ stage, error }]
  })
  return (
    <SettingsCard title={t('facts.title')}>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Fact label={t('facts.result')} value={bots(`runState.${run.state}`)} />
        <Fact label={t('facts.started')} value={askedBy(run)} />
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

function Fact({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="grid gap-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
