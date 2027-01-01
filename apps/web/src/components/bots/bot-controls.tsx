'use client'

import { BOT_STATE, type BotState } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useTrySettings } from '@/lib/bots/use-try-settings'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PLAN_CHOICE_PATH } from '@/lib/session/areas'
import { PendingLabel } from '@/components/account/pending-label'

const NOTHING = z.object({})

/** Pausing and resuming a bot, running it now, and previewing its post. */
export function BotControls({
  botId,
  state,
  pausedByPlan = false
}: {
  botId: string
  state: BotState
  /** The plan paused the bot (task 17.9): it comes back by the choice of what stays active, not by a press here. */
  pausedByPlan?: boolean
}): JSX.Element {
  const t = useTranslations('Bots.control')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [started, setStarted] = useState(false)
  const { body: tries } = useTrySettings(botId)
  const [pressed, setPressed] = useState<'toggle' | 'run' | 'preview'>('toggle')
  const params = { params: { path: { botId } } }
  const paused = state === BOT_STATE.Paused

  const toggle = useApiForm({
    schema: NOTHING,
    send: () => (paused ? api.POST('/bots/{botId}/resume', params) : api.POST('/bots/{botId}/pause', params)),
    onSuccess: () => {
      router.refresh()
    }
  })
  const preview = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/bots/{botId}/runs/preview', { ...params, body: tries }),
    onSuccess: (_body, { id }) => {
      router.push(`/app/bots/${botId}/runs/${id}`)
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

  const forms = { toggle, run, preview }
  // Only the last press is answered: an older refusal beside a new "started" would say two things at once
  const press = (button: keyof typeof forms): void => {
    setStarted(false)
    setPressed(button)
    void forms[button].run({})
  }

  return (
    <SettingsCard id="controls" title={t('title')}>
      <div className="flex flex-wrap gap-2">
        {paused && pausedByPlan ? (
          <Button variant="outline" asChild>
            <Link href={PLAN_CHOICE_PATH}>{t('chooseWhatStays')}</Link>
          </Button>
        ) : (
          <Button
            variant="outline"
            disabled={toggle.pending}
            onClick={() => {
              press('toggle')
            }}
          >
            <PendingLabel
              pending={toggle.pending}
              label={paused ? t('resume') : t('pause')}
              pendingLabel={t('working')}
            />
          </Button>
        )}
        <Button
          disabled={run.pending}
          onClick={() => {
            press('run')
          }}
        >
          <PendingLabel pending={run.pending} label={t('run')} pendingLabel={t('working')} />
        </Button>
        <Button
          variant="outline"
          disabled={preview.pending}
          onClick={() => {
            press('preview')
          }}
        >
          <PendingLabel pending={preview.pending} label={t('preview')} pendingLabel={t('working')} />
        </Button>
      </div>
      {paused ? <p className="text-sm text-muted-foreground">{t('pausedHint')}</p> : null}
      <p className="text-sm text-muted-foreground">{t('previewHint')}</p>
      <FormStatus text={started ? t('started') : null} />
      <FormFailure failure={forms[pressed].failure} />
    </SettingsCard>
  )
}
