'use client'

import { API_ERROR_CODE, type Limit } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { copyNameOf } from '@/lib/bots/copy-name'
import { useApiForm } from '@/lib/forms/use-api-form'
import { LimitNotice } from './limit-notice'
import { PendingLabel } from '@/components/account/pending-label'

/** A copy of a bot: a new bot with the same setup, which the plan's limit counts. */
export function CopyCard({ botId, name, botLimit }: { botId: string; name: string; botLimit: Limit }): JSX.Element {
  const t = useTranslations('Bots')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [limited, setLimited] = useState(false)

  const form = useApiForm({
    schema: z.object({}),
    send: () =>
      api.POST('/bots/{botId}/duplicate', {
        params: { path: { botId } },
        body: { name: copyNameOf(name, (shown) => t('copy.name', { name: shown })) }
      }),
    onSuccess: (_body, copy) => {
      router.push(`/app/bots/${copy.id}`)
    },
    onRefused: (failure) => {
      if (failure !== API_ERROR_CODE.BotLimit) return false
      setLimited(true)
      return true
    }
  })

  return (
    <SettingsCard title={t('copy.title')} lead={t('copy.lead')}>
      <Button
        variant="outline"
        disabled={form.pending}
        onClick={() => {
          setLimited(false)
          void form.run({})
        }}
      >
        <PendingLabel pending={form.pending} label={t('copy.button')} pendingLabel={t('copy.working')} />
      </Button>
      {limited && <LimitNotice limit={botLimit} />}
      <FormFailure failure={form.failure} />
    </SettingsCard>
  )
}
