'use client'

import { BOT_STATE, type BotState } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/** Pausing and resuming a bot, and running it now. */
export function BotControls({ botId, state }: { botId: string; state: BotState }): JSX.Element {
  const t = useTranslations('Bots.control')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [started, setStarted] = useState(false)
  const params = { params: { path: { botId } } }
  const paused = state === BOT_STATE.Paused

  const toggle = useApiForm({
    schema: NOTHING,
    send: () => (paused ? api.POST('/bots/{botId}/resume', params) : api.POST('/bots/{botId}/pause', params)),
    onSuccess: () => {
      router.refresh()
    }
  })
  const run = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/bots/{botId}/runs', params),
    onSuccess: () => {
      setStarted(true)
      router.refresh()
    }
  })

  return (
    <SettingsCard title={t('title')}>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={toggle.pending}
          onClick={() => {
            setStarted(false)
            void toggle.run({})
          }}
        >
          {toggle.pending ? t('working') : paused ? t('resume') : t('pause')}
        </Button>
        <Button
          disabled={run.pending || paused}
          onClick={() => {
            setStarted(false)
            void run.run({})
          }}
        >
          {run.pending ? t('working') : t('run')}
        </Button>
      </div>
      <FormStatus text={started ? t('started') : null} />
      <FormFailure failure={toggle.failure ?? run.failure} />
    </SettingsCard>
  )
}
