import type { Run } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** What asked for a run: its trigger, or an admin's press of "Run now". */
export function useAskedBy(): (run: Pick<Run, 'trigger' | 'byAdmin'>) => string {
  const t = useTranslations('Runs')
  return ({ trigger, byAdmin }) => t(byAdmin ? 'trigger.admin' : `trigger.${trigger}`)
}

/** A run's line in a list: how it ended beside what asked for it, so that presses are told apart, and why it did not start. */
export function RunSummary({ run }: { run: Run }): JSX.Element {
  const t = useTranslations('Runs')
  const bots = useTranslations('Bots')
  const askedBy = useAskedBy()
  return (
    <>
      <p className="text-sm">
        {bots(`runState.${run.state}`)} · {askedBy(run)}
      </p>
      {run.skipReason !== undefined && (
        <p className="text-sm text-muted-foreground">{t(`skipped.${run.skipReason}`)}</p>
      )}
    </>
  )
}
