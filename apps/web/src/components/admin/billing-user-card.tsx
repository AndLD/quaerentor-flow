'use client'

import {
  type AdminBillingEvent,
  type AdminSubscription,
  PAYMENT_MODE,
  type PaymentMode,
  type UserBilling
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { ModeBadge, subscriptionColumns } from './billing-columns'

const MODES = [PAYMENT_MODE.Live, PAYMENT_MODE.Test] as const

/** One mode of a user's billing: its subscriptions and the events the gateway told of them, marked by the mode and apart from the other's. */
function ModeSection({
  mode,
  subscriptions,
  events,
  timeZone
}: {
  mode: PaymentMode
  subscriptions: readonly AdminSubscription[]
  events: readonly AdminBillingEvent[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminBilling')
  const zoned = useZonedTime(timeZone)
  const eventColumns: [Column<AdminBillingEvent>, ...Column<AdminBillingEvent>[]] = [
    { key: 'at', heading: t('event.at'), cell: ({ occurredAt }) => zoned.timeToSecond(occurredAt) },
    { key: 'kind', heading: t('event.kind'), cell: ({ kind }) => t(`event.kinds.${kind}`) },
    { key: 'gatewayKind', heading: t('event.gatewayKind'), cell: ({ gatewayKind }) => gatewayKind },
    {
      key: 'outcome',
      heading: t('event.outcome'),
      cell: ({ outcome, handledAt }) =>
        handledAt === null ? t('event.waits') : t(`event.outcomes.${outcome ?? 'nothing'}`)
    },
    {
      key: 'subscription',
      heading: t('event.subscription'),
      cell: ({ gatewaySubscriptionId }) => gatewaySubscriptionId,
      address: true
    }
  ]
  return (
    <section data-testid={`billing-${mode}`} aria-label={t(`modes.${mode}`)} className="grid gap-3">
      <h3 className="flex items-center gap-2 text-base font-semibold">
        <ModeBadge mode={mode} />
        {t(`modes.${mode}`)}
      </h3>
      {subscriptions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('user.noSubscriptions')}</p>
      ) : (
        <DataTable
          label={t('user.subscriptions', { mode: t(`modes.${mode}`) })}
          columns={subscriptionColumns(t, zoned, { withUser: false })}
          rows={subscriptions}
          rowKey={({ id }) => id}
        />
      )}
      {events.length > 0 && (
        <DataTable
          label={t('user.events', { mode: t(`modes.${mode}`) })}
          columns={eventColumns}
          rows={events}
          rowKey={({ gateway, id }) => `${gateway}/${id}`}
        />
      )}
    </section>
  )
}

/**
 * One user's billing for an admin who helps them (task 17.8): the plan they hold, and their subscriptions and the events the gateway told of them,
 * the live ones and the test ones each in a section of their own. No card is there: the service holds none.
 */
export function BillingUserCard({ billing, timeZone }: { billing: UserBilling; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminBilling')
  return (
    <SettingsCard title={billing.user.email ?? t('erased')} lead={t('user.lead', { plan: billing.plan })} selectable>
      <div data-testid="billing-user" className="grid gap-6">
        {MODES.map((mode) => (
          <ModeSection
            key={mode}
            mode={mode}
            subscriptions={billing.subscriptions.filter((each) => each.mode === mode)}
            events={billing.events.filter((each) => each.mode === mode)}
            timeZone={timeZone}
          />
        ))}
      </div>
    </SettingsCard>
  )
}
