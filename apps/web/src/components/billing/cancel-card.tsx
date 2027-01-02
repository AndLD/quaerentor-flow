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
import type { BillingStoreOfCard } from '@/lib/billing/change-terms'
import { type ApiOutcome, useApiForm } from '@/lib/forms/use-api-form'

/**
 * The cancellation of the plan (task 17.7), in two presses: the first says what it does and the day the plan ends, the second does it. A dispute
 * costs more than a plan, so nothing is cancelled by one press. The plan stays to the end of the paid period, then the account is on the Free plan.
 */
export function CancelCard({
  plan,
  when,
  store = 'live'
}: {
  plan: string
  when: string | null
  /** The store of the subscription: the user's own, or the admin's test one on the page of test payments (task 17.15). */
  store?: BillingStoreOfCard
}): JSX.Element {
  const t = useTranslations('Billing.cancel')
  const router = useRouter()
  const [asked, setAsked] = useState(false)
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: z.object({}),
    // Either answer only makes the page read itself again
    send: (): Promise<ApiOutcome> =>
      store === 'test' ? api.DELETE('/admin/billing/test/subscription') : api.DELETE('/billing/subscription'),
    onSuccess: () => {
      setAsked(false)
      router.refresh()
    }
  })
  return (
    <SettingsCard id="cancel" title={t('title')} lead={t('lead')}>
      {asked ? (
        <div role="alertdialog" aria-labelledby="cancel-question" className="grid gap-3 rounded-lg border p-4 text-sm">
          <p id="cancel-question" data-testid="cancel-question" className="font-medium">
            {t('question', { plan, known: when === null ? 'no' : 'yes', when: when ?? '' })}
          </p>
          <FormFailure failure={form.failure} />
          <div className="flex flex-wrap gap-3">
            <Button
              variant="destructive"
              disabled={form.pending}
              onClick={() => {
                void form.run({})
              }}
            >
              <PendingLabel pending={form.pending} label={t('confirm')} pendingLabel={t('cancelling')} />
            </Button>
            <Button
              variant="outline"
              disabled={form.pending}
              onClick={() => {
                setAsked(false)
              }}
            >
              {t('keep')}
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button
            variant="outline"
            onClick={() => {
              setAsked(true)
            }}
          >
            {t('ask')}
          </Button>
        </div>
      )}
    </SettingsCard>
  )
}
