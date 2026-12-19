import type { Run } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { useRunTime } from './use-run-time'

/** A bot's newest runs, each with what started it, how it ended and the way to its breakdown and posts. */
export function RunList({ botId, runs, timeZone }: { botId: string; runs: Run[]; timeZone: string }): JSX.Element {
  const t = useTranslations('Runs')
  const bots = useTranslations('Bots')
  const when = useRunTime(timeZone)
  return (
    <SettingsCard title={t('list.title')} lead={t('list.lead')}>
      {runs.length === 0 ? (
        <p>{bots('noRuns')}</p>
      ) : (
        <ul className="grid gap-4">
          {runs.map((run) => (
            <li key={run.id} className="grid gap-1">
              <Link
                href={`/app/bots/${botId}/runs/${run.id}`}
                data-selectable
                className="font-medium underline-offset-4 hover:underline"
              >
                {when(run.createdAt)}
              </Link>
              <p className="text-sm">{bots(`runState.${run.state}`)}</p>
              <p className="text-sm text-muted-foreground">
                {run.skipReason === undefined ? t(`trigger.${run.trigger}`) : t(`skipped.${run.skipReason}`)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
