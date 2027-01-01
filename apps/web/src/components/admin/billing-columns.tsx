import { type AdminSubscription, PAYMENT_MODE, type PaymentMode } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import type { Column } from '@/components/data/data-table'
import { formatUsd } from '@/lib/plans/money'
import type { ZonedTime } from '@/lib/time/use-zoned-time'

/** The mode of a payment, said in words and marked by colour, so that a test one is never taken for a live one. */
export function ModeBadge({ mode }: { mode: PaymentMode }): JSX.Element {
  const t = useTranslations('AdminBilling')
  return (
    <span
      data-mode={mode}
      className={
        mode === PAYMENT_MODE.Test
          ? 'rounded-md border border-amber-500 bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:bg-amber-950 dark:text-amber-100'
          : 'rounded-md border border-emerald-600 bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100'
      }
    >
      {t(`modes.${mode}`)}
    </span>
  )
}

type Words = ReturnType<typeof useTranslations<'AdminBilling'>>

/** What the columns of a list of subscriptions need to say: the page's words and the person's time. */
export function subscriptionColumns(
  t: Words,
  zoned: ZonedTime,
  options: { withUser: boolean; open?: (subscription: AdminSubscription) => ReactNode }
): [Column<AdminSubscription>, ...Column<AdminSubscription>[]] {
  const user: Column<AdminSubscription> = {
    key: 'user',
    heading: t('columns.user'),
    cell: ({ user: holder }) => holder?.email ?? t('erased')
  }
  const rest: Column<AdminSubscription>[] = [
    {
      key: 'plan',
      heading: t('columns.plan'),
      cell: ({ planId, period, price, next }) => (
        <span>
          {planId} · {t(`periods.${period}`)} · {formatUsd(price.amountCents)}
          {next !== null && (
            <span className="block text-muted-foreground">
              {t('next', { plan: next.planId, period: t(`periods.${next.period}`) })}
            </span>
          )}
        </span>
      )
    },
    {
      key: 'state',
      heading: t('columns.state'),
      cell: ({ state, endReason }) => (
        <span>
          {t(`states.${state}`)}
          {endReason !== null && <span className="block text-muted-foreground">{t(`endReasons.${endReason}`)}</span>}
        </span>
      )
    },
    {
      key: 'periodEnd',
      heading: t('columns.periodEnd'),
      cell: ({ periodEnd }) => (periodEnd === null ? '—' : zoned.day(periodEnd))
    },
    { key: 'startedAt', heading: t('columns.startedAt'), cell: ({ startedAt }) => zoned.day(startedAt) },
    { key: 'mode', heading: t('columns.mode'), cell: ({ mode }) => <ModeBadge mode={mode} /> },
    {
      key: 'gateway',
      heading: t('columns.gateway'),
      cell: ({ gatewaySubscriptionId, gatewayCustomerId }) => (
        <span>
          {gatewaySubscriptionId}
          {gatewayCustomerId !== null && <span className="block text-muted-foreground">{gatewayCustomerId}</span>}
        </span>
      ),
      address: true
    }
  ]
  const open = options.open
  const actions: Column<AdminSubscription>[] =
    open === undefined ? [] : [{ key: 'open', heading: t('columns.open'), cell: open, actions: true }]
  return [...(options.withUser ? [user] : []), ...rest, ...actions] as [
    Column<AdminSubscription>,
    ...Column<AdminSubscription>[]
  ]
}
