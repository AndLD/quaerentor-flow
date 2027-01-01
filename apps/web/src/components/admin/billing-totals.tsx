import type { BillingTotals } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { formatUsd } from '@/lib/plans/money'

/** The three totals of the live mode, each with what it counts beside it: a test payment, a plan an admin gave and a trial count nowhere. */
export function BillingTotalsCard({ totals }: { totals: BillingTotals }): JSX.Element {
  const t = useTranslations('AdminBilling.totals')
  const figures = [
    { key: 'payingUsers', value: String(totals.payingUsers) },
    { key: 'monthlyIncome', value: formatUsd(totals.monthlyIncome.amountCents) },
    { key: 'failedOpen', value: String(totals.failedOpen) }
  ] as const
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <dl data-testid="billing-totals" className="grid gap-4 @container sm:grid-cols-3">
        {figures.map(({ key, value }) => (
          <div key={key} data-testid={`total-${key}`} className="grid gap-1">
            <dt className="text-sm font-medium">{t(`${key}.name`)}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
            <dd className="text-sm text-muted-foreground">{t(`${key}.counts`)}</dd>
          </div>
        ))}
      </dl>
    </SettingsCard>
  )
}
