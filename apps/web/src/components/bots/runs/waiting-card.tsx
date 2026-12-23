'use client'

import { type Run, REVIEW_STATE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { useWaitedFor } from './review-rules'

/** The posts of a bot that wait for their user's review, each with until when (or its age, when it has no expiry) and the way to its page; nothing when none waits. */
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
  const waiting = runs.filter((run) => run.review?.state === REVIEW_STATE.Waiting)
  if (waiting.length === 0) return null
  return (
    <SettingsCard title={t('title', { count: waiting.length })} lead={t('lead')}>
      <ul className="grid gap-3">
        {waiting.map((run) => (
          <WaitingPost key={run.id} botId={botId} run={run} timeZone={timeZone} />
        ))}
      </ul>
    </SettingsCard>
  )
}

/** One waiting post: the way to it, and its end or, with no expiry, how long it has waited. */
function WaitingPost({ botId, run, timeZone }: { botId: string; run: Run; timeZone: string }): JSX.Element {
  const t = useTranslations('Runs.waiting')
  const { time: when } = useZonedTime(timeZone)
  const age = useWaitedFor(run.updatedAt)
  const until = run.review?.expiresAt
  return (
    <li className="grid gap-1">
      <Link href={`/app/bots/${botId}/runs/${run.id}`} data-selectable className="font-medium">
        {t('post', { when: when(run.createdAt) })}
      </Link>
      <p className="text-sm">
        {until === undefined
          ? t('noExpiry', { age: age ?? '…' })
          : t(run.review?.atEnd === 'publish' ? 'untilPublish' : 'until', { until: when(until) })}
      </p>
    </li>
  )
}
