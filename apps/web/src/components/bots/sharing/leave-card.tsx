'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** A guest's way out of a bot that was shared with them, after a question; the owner is told (task 22.4). */
export function LeaveCard({ botId, name, owner }: { botId: string; name: string; owner: string }): JSX.Element {
  const t = useTranslations('Sharing.leave')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const form = useApiForm({
    schema: z.object({}),
    send: () => api.POST('/bots/{botId}/leave', { params: { path: { botId } } }),
    onSuccess: () => {
      router.push('/app/bots?left=1')
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead', { owner })}>
      {confirming ? (
        <div role="group" aria-label={t('confirm', { name })} className="grid gap-3">
          <p data-selectable>{t('confirm', { name })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="border-destructive text-destructive"
              disabled={form.pending}
              onClick={() => void form.run({})}
            >
              <PendingLabel pending={form.pending} label={t('yes')} pendingLabel={t('working')} />
            </Button>
            <Button
              variant="ghost"
              disabled={form.pending}
              onClick={() => {
                setConfirming(false)
              }}
            >
              {t('no')}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="outline"
          className="w-fit border-destructive text-destructive"
          onClick={() => {
            setConfirming(true)
          }}
        >
          {t('button')}
        </Button>
      )}
      <FormFailure failure={form.failure} />
    </SettingsCard>
  )
}
