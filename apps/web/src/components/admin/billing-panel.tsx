'use client'

import type { BillingList, BillingTotals } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { BillingPayments } from './billing-payments'
import { BillingSubscriptions } from './billing-subscriptions'
import { BillingTotalsCard } from './billing-totals'

const TABS = ['subscriptions', 'payments'] as const

/**
 * The subscriptions and the payments for the admins who help users (task 17.8): the totals of the live mode at the top, then the list of the
 * subscriptions or the list of the payments, each of one mode at a time. An invoice and a refund are made at the gateway, not here, and the page says so.
 * No card is shown, since the service holds none.
 */
export function BillingPanel({
  first,
  totals,
  user,
  timeZone,
  canCompare
}: {
  first: BillingList
  totals: BillingTotals
  /** The user the page was opened for from their own page: their id. */
  user: string | null
  timeZone: string
  /** Whether the admin holds `buying.manage`, which the comparison of a user's subscriptions with the gateway asks for. */
  canCompare: boolean
}): JSX.Element {
  const t = useTranslations('AdminBilling')
  const [tab, setTab] = useState<(typeof TABS)[number]>('subscriptions')
  return (
    <div className="grid gap-6">
      <BillingTotalsCard totals={totals} />
      <p className="text-sm text-muted-foreground">{t('gatewayNote')}</p>
      <div role="group" aria-label={t('tabsLabel')} className="flex flex-wrap gap-2">
        {TABS.map((each) => (
          <Button
            key={each}
            variant={tab === each ? 'default' : 'outline'}
            aria-pressed={tab === each}
            onClick={() => {
              setTab(each)
            }}
          >
            {t(`tabs.${each}`)}
          </Button>
        ))}
      </div>
      {tab === 'subscriptions' ? (
        <BillingSubscriptions first={first} user={user} timeZone={timeZone} canCompare={canCompare} />
      ) : (
        <BillingPayments user={user} timeZone={timeZone} />
      )}
    </div>
  )
}
