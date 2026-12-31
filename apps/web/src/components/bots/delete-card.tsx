'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PendingLabel } from '@/components/account/pending-label'

/** The deletion of a bot, which asks to be confirmed before it sends anything. */
export function DeleteCard({ botId, name }: { botId: string; name: string }): JSX.Element {
  const t = useTranslations('Bots.delete')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)

  const form = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/bots/{botId}', { params: { path: { botId } } }),
    onSuccess: () => {
      router.push('/app/bots')
    }
  })

  return (
    <SettingsCard id="delete" title={t('title')} lead={t('lead')}>
      {confirming ? (
        <div role="group" aria-label={t('confirm', { name })} className="grid gap-3">
          <p>{t('confirm', { name })}</p>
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
