'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** How the browser goes to the gateway's page: a seam for the tests. */
export const browser = {
  goTo: (url: string): void => {
    window.location.assign(url)
  }
}

/**
 * The way to the customer's own page at the payment gateway (task 17.7), where the card is replaced and the invoices are downloaded: the service holds
 * neither. The address holds for a short time, so it is asked for at the press and never kept on the page. Nothing else that page offers is relied on.
 */
export function CustomerPageCard(): JSX.Element {
  const t = useTranslations('Billing.customerPage')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: z.object({}),
    send: () => api.POST('/billing/customer-page'),
    onSuccess: (_body, { url }) => {
      browser.goTo(url)
    }
  })
  return (
    <SettingsCard id="customer-page" title={t('title')} lead={t('lead')}>
      <FormFailure failure={form.failure} />
      <div>
        <Button
          variant="outline"
          disabled={form.pending}
          onClick={() => {
            void form.run({})
          }}
        >
          <PendingLabel pending={form.pending} label={t('open')} pendingLabel={t('opening')} />
        </Button>
      </div>
    </SettingsCard>
  )
}
