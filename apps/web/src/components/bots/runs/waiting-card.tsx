import { type Run, REVIEW_STATE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** The posts of a bot that wait for their user's review, each with until when and the way to its page; nothing when none waits. */
export function WaitingCard({
  botId,
  runs,
  timeZone
}: {
  botId: string
  runs: readonly Run[]
  timeZone: string
}): JSX.Element | null {
  const t = useTranslations('Runs.waiting')
  const { time: when } = useZonedTime(timeZone)
  const waiting = runs.flatMap((run) =>
    run.review?.state === REVIEW_STATE.Waiting ? [{ run, until: run.review.expiresAt }] : []
  )
  if (waiting.length === 0) return null
  return (
    <SettingsCard title={t('title', { count: waiting.length })} lead={t('lead')}>
      <ul className="grid gap-3">
        {waiting.map(({ run, until }) => (
          <li key={run.id} className="grid gap-1">
            <Link href={`/app/bots/${botId}/runs/${run.id}`} data-selectable className="font-medium">
              {t('post', { when: when(run.createdAt) })}
            </Link>
            <p className="text-sm">{t('until', { until: when(until) })}</p>
          </li>
        ))}
      </ul>
    </SettingsCard>
  )
}
