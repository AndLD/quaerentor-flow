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
import { useTrySettings } from '@/lib/bots/use-try-settings'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/** After a test post from the bot's own sources: the same bot again, searching the web too on the service's key (task 21.8). */
export function WiderRunCard({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('Test.wider')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const { body: tries } = useTrySettings(botId)
  const start = useApiForm({
    schema: NOTHING,
    send: () =>
      api.POST('/bots/{botId}/runs/test', {
        params: { path: { botId } },
        body: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, wider: true, ...tries }
      }),
    onSuccess: (_body, { id }) => {
      router.push(`/app/bots/${botId}/runs/${id}`)
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <Button variant="outline" className="w-fit" disabled={start.pending} onClick={() => void start.run({})}>
        <PendingLabel pending={start.pending} label={t('run')} pendingLabel={t('working')} />
      </Button>
      <FormFailure failure={start.failure} />
    </SettingsCard>
  )
}
