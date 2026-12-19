'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { ExportLink } from '@/components/data/export-link'
import { UserBar } from '@/components/shell/user-bar'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { AREA_PATH } from '@/lib/session/areas'
import { AccountCard } from './account-card'
import { FormFailure } from './form-failure'
import { PendingLabel } from '@/components/account/pending-label'

const DATE = { dateStyle: 'long' } as const

/**
 * What a person whose account is being deleted sees (task 12.18): the day its data is erased, the export, the way to keep the account and
 * the way out. Keeping it brings the cabinet back, with the bots still paused.
 */
export function DeletionCard({
  email,
  eraseAt,
  timeZone
}: {
  email: string | null
  eraseAt: string
  timeZone: string
}): JSX.Element {
  const t = useTranslations('Deletion')
  const format = useFormatter()
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/account/deletion'),
    onSuccess: () => {
      router.replace(AREA_PATH.Cabinet)
      router.refresh()
    }
  })
  return (
    <AccountCard
      title={t('title')}
      lead={t('lead', { date: format.dateTime(new Date(eraseAt), { ...DATE, timeZone }) })}
      footer={<UserBar email={email} />}
    >
      <div className="grid gap-4">
        <p className="text-sm">{t('text')}</p>
        <div className="flex flex-wrap gap-3">
          <ExportLink label={t('export')} />
          <Button
            disabled={form.pending}
            onClick={() => {
              void form.run({})
            }}
          >
            <PendingLabel pending={form.pending} label={t('keep')} pendingLabel={t('keeping')} />
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">{t('paused')}</p>
        <FormFailure failure={form.failure} />
      </div>
    </AccountCard>
  )
}
