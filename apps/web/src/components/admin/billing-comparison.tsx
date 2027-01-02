'use client'

import { type ComparisonReport } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/**
 * The comparison of one user's subscriptions with the gateway's, started by an admin who holds `buying.manage` (task 17.12): the same read that the daily
 * pass makes, brought to the gateway's state by the handlers of a webhook. The report is numbers alone, and the user's billing is read again after it,
 * since the comparison may have changed it.
 */
export function BillingComparison({
  userId,
  onCompared
}: {
  userId: string
  /** Called once a comparison is done, to read the user's billing again. */
  onCompared: () => void
}): JSX.Element {
  const t = useTranslations('AdminBilling.comparison')
  const [api] = useState(() => createApiClient())
  const [report, setReport] = useState<ComparisonReport | null>(null)
  const form = useApiForm({
    schema: z.strictObject({ userId: z.uuid() }),
    send: (body) => api.POST('/admin/users/{userId}/subscription-comparison', { params: { path: body } }),
    onSuccess: (_body, answer) => {
      setReport(answer)
      onCompared()
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <div className="grid gap-3">
        <FormFailure failure={form.failure} />
        {report !== null && (
          <p data-testid="comparison-report" data-selectable className="text-sm">
            {t('report', report)}
          </p>
        )}
        <div>
          <Button
            variant="outline"
            disabled={form.pending}
            onClick={() => {
              void form.run({ userId })
            }}
          >
            <PendingLabel pending={form.pending} label={t('run')} pendingLabel={t('running')} />
          </Button>
        </div>
      </div>
    </SettingsCard>
  )
}
