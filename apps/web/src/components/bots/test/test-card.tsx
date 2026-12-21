'use client'

import { TEST_RESIDENCE, type TestMode } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import type { TOPIC_EXAMPLES } from '@/lib/guide/steps'
import { useRunTime } from '../runs/use-run-time'
import { SamplePost } from './sample-post'
import { WaitButton } from './wait-button'
import { KEYS_PATH } from '@/lib/session/areas'

const NOTHING = z.object({})
const residence = z.object({ outside: z.boolean() })

interface TestCardProps {
  botId: string
  mode: TestMode
  /** The example whose sample post stands in for a run that cannot be made. */
  example: (typeof TOPIC_EXAMPLES)[number]
  /** The newest test run of the bot, which the card leads to. */
  lastRunId: string | null
  timeZone: string
}

/** Why no test run can be made now, or nothing when one can. */
function blocked(mode: TestMode): 'region' | 'used' | 'today' | 'busy' | null {
  if (mode.residence === TEST_RESIDENCE.Inside || mode.regionRefused) return 'region'
  if (mode.left === 0) return 'used'
  if (mode.leftToday === 0) return 'today'
  return !mode.ready || mode.serviceOpensAt !== undefined ? 'busy' : null
}

/**
 * The test mode on a bot's page (record 0013): the question of where the user lives, then a test run, or, where none can be made, why, a
 * sample post and the way on with a key of their own.
 */
export function TestCard({ botId, mode, example, lastRunId, timeZone }: TestCardProps): JSX.Element {
  const t = useTranslations('Test')
  const router = useRouter()
  const when = useRunTime(timeZone)
  const [api] = useState(() => createApiClient())
  const answer = useApiForm({
    schema: residence,
    send: (body) => api.PUT('/test-mode/residence', { body }),
    onSuccess: () => {
      router.refresh()
    }
  })
  const start = useApiForm({
    schema: NOTHING,
    send: () =>
      api.POST('/bots/{botId}/runs/test', {
        params: { path: { botId } },
        body: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }
      }),
    onSuccess: (_body, { id }) => {
      router.push(`/app/bots/${botId}/runs/${id}`)
    }
  })
  const reason = blocked(mode)
  const asks = mode.residence === TEST_RESIDENCE.Unanswered && !mode.regionRefused

  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {asks && (
        <div role="group" aria-label={t('residence.question')} className="grid gap-3">
          <p>{t('residence.question')}</p>
          <p className="text-sm text-muted-foreground">{t('residence.notice')}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={answer.pending} onClick={() => void answer.run({ outside: true })}>
              {t('residence.elsewhere')}
            </Button>
            <Button variant="outline" disabled={answer.pending} onClick={() => void answer.run({ outside: false })}>
              {t('residence.there')}
            </Button>
          </div>
        </div>
      )}
      {!asks && reason === null && (
        <>
          <p className="text-sm text-muted-foreground">{t('left', { left: mode.left, today: mode.leftToday })}</p>
          <Button className="w-fit" disabled={start.pending} onClick={() => void start.run({})}>
            <PendingLabel pending={start.pending} label={t('run')} pendingLabel={t('working')} />
          </Button>
        </>
      )}
      {!asks && reason !== null && (
        <>
          <p>
            {reason === 'today' && mode.opensAt !== undefined
              ? t('blocked.todayUntil', { when: when(mode.opensAt) })
              : t(`blocked.${reason}`)}
          </p>
          <SamplePost example={example} />
          <Link href={KEYS_PATH} className="w-fit font-medium underline underline-offset-4">
            {t('addKey')}
          </Link>
          {(reason === 'busy' || reason === 'today') && <WaitButton waiting={mode.waiting} />}
        </>
      )}
      {lastRunId !== null && (
        <Link href={`/app/bots/${botId}/runs/${lastRunId}`} className="w-fit font-medium underline underline-offset-4">
          {t('lastPost')}
        </Link>
      )}
      <FormFailure failure={answer.failure ?? start.failure} />
    </SettingsCard>
  )
}
