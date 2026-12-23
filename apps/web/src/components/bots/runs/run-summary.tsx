import type { Run } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** What asked for a run: its trigger, or an admin's press of "Run now". */
export function useAskedBy(): (run: Pick<Run, 'trigger' | 'byAdmin'>) => string {
  const t = useTranslations('Runs')
  return ({ trigger, byAdmin }) => t(byAdmin ? 'trigger.admin' : `trigger.${trigger}`)
}

/** A run's line in a list: how it ended beside what asked for it, so that presses are told apart, and why it did not start. */
export function RunSummary({ run, timeZone }: { run: Run; timeZone: string }): JSX.Element {
  const t = useTranslations('Runs')
  const bots = useTranslations('Bots')
  const askedBy = useAskedBy()
  const { time: when } = useZonedTime(timeZone)
  return (
    <>
      <p className="text-sm">
        {bots(`runState.${run.state}`)} · {askedBy(run)}
      </p>
      {run.review?.state === 'waiting' && (
        <p className="text-sm">
          {run.review.expiresAt === undefined
            ? t('facts.review.waitsNoEnd')
            : t('facts.review.waitsUntil', { until: when(run.review.expiresAt) })}
        </p>
      )}
      {run.skipReason !== undefined && (
        <p className="text-sm text-muted-foreground">{t(`skipped.${run.skipReason}`)}</p>
      )}
    </>
  )
}
