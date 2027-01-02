'use client'

import { type Plan, type PlanPeriod, startCheckoutSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { formatUsd } from '@/lib/plans/money'
import { type AppliedPromo, PromoCodeField } from './promo-code-field'

/** How the browser goes to the gateway's page: a seam for the tests. */
export const browser = {
  goTo: (url: string): void => {
    window.location.assign(url)
  }
}

/**
 * The payment of a plan (task 17.3): the period with its price, and the button that asks the API for the gateway's checkout and sends the buyer to it.
 * The gateway's page takes the card; the service never sees one. A refusal (buying closed, a subscription held already, the gateway down) is said
 * in the form's own words.
 */
export function CheckoutButton({ planId, prices }: { planId: string; prices: Plan['prices'] }): JSX.Element {
  const t = useTranslations('Checkout')
  const name = useId()
  // The first period the plan has a price for: a plan sold by the year alone starts at the year
  const [period, setPeriod] = useState<PlanPeriod>(prices.month === null ? 'year' : 'month')
  // A code checked for one period says nothing of the other, so it is taken off when the period changes
  const [promo, setPromo] = useState<AppliedPromo | null>(null)
  const api = createApiClient()
  const form = useApiForm({
    schema: startCheckoutSchema,
    send: (body) => api.POST('/billing/checkout', { body }),
    onSuccess: (_body, { url }) => {
      browser.goTo(url)
    }
  })
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({ planId, period, ...(promo !== null && { promoCode: promo.code }) })
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium">{t('period')}</legend>
        {(['month', 'year'] as const).map((each) => {
          const price = prices[each]
          if (price === null) return null
          return (
            <label key={each} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={name}
                value={each}
                checked={period === each}
                onChange={() => {
                  setPeriod(each)
                  setPromo(null)
                }}
                className="size-4 accent-primary"
              />
              {t(each, { price: formatUsd(price.amountCents) })}
            </label>
          )
        })}
      </fieldset>
      <PromoCodeField planId={planId} period={period} applied={promo} onApplied={setPromo} />
      <p className="text-sm text-muted-foreground">{t('gatewayPage')}</p>
      <FormFailure failure={form.failure} />
      <div>
        <Button type="submit" disabled={form.pending}>
          <PendingLabel pending={form.pending} label={t('pay')} pendingLabel={t('paying')} />
        </Button>
      </div>
    </form>
  )
}
