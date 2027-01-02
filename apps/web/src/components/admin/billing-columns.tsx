import {
  type AdminDiscount,
  type AdminPayment,
  type AdminSubscription,
  DISCOUNT_KIND,
  PAYMENT_MODE,
  type PaymentMode
} from '@quaerentor/contracts'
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

export type Words = ReturnType<typeof useTranslations<'AdminBilling'>>

/** An amount of money as the list writes it: dollars and cents, and a word for what the event did not tell. */
export const amountText = (t: Words, amount: { amountCents: number; currency: string } | null): string =>
  amount === null
    ? t('unknownAmount')
    : amount.currency === 'USD'
      ? formatUsd(amount.amountCents)
      : `${(amount.amountCents / 100).toFixed(2)} ${amount.currency}`

/** A discount in words: what it takes off, under which code, and for how many payments more when it does not take off every one. */
export const discountText = (t: Words, { code, kind, value, paymentsLeft }: AdminDiscount): string => {
  const off =
    kind === DISCOUNT_KIND.Percent
      ? t('discount.percent', { code, value })
      : kind === DISCOUNT_KIND.Amount
        ? t('discount.amount', { code, value: formatUsd(value) })
        : t('discount.freeMonths', { code, value })
  return paymentsLeft === null ? off : `${off} · ${t('discount.left', { count: paymentsLeft })}`
}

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
      cell: ({ planId, period, price, discount }) => (
        <span>
          {planId} · {t(`periods.${period}`)} · {amountText(t, price)}
          {discount !== null && (
            <span data-testid="discount" className="block text-muted-foreground">
              {discountText(t, discount)}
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
      key: 'nextPayment',
      heading: t('columns.nextPayment'),
      cell: ({ nextPayment, periodEnd, state }) =>
        nextPayment === null ? (
          <span>{state === 'ending' && periodEnd !== null ? t('endsOn', { day: zoned.day(periodEnd) }) : '—'}</span>
        ) : (
          <span>
            {amountText(t, nextPayment)}
            {nextPayment.at !== null && (
              <span className="block text-muted-foreground">{zoned.day(nextPayment.at)}</span>
            )}
          </span>
        )
    },
    {
      key: 'waiting',
      heading: t('columns.waiting'),
      cell: ({ next }) =>
        next === null ? (
          '—'
        ) : (
          <span>
            {next.planId} · {t(`periods.${next.period}`)} · {amountText(t, next.price)}
          </span>
        )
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

/** The columns of the list of payments: when, whose, what for, the result, and the amount the gateway says was charged (or that it does not tell it). */
export function paymentColumns(t: Words, zoned: ZonedTime): [Column<AdminPayment>, ...Column<AdminPayment>[]] {
  return [
    { key: 'at', heading: t('payments.at'), cell: ({ at }) => zoned.timeToSecond(at) },
    { key: 'user', heading: t('columns.user'), cell: ({ user }) => user?.email ?? t('erased') },
    {
      key: 'plan',
      heading: t('columns.plan'),
      cell: ({ planId, period }) => (planId === null || period === null ? '—' : `${planId} · ${t(`periods.${period}`)}`)
    },
    {
      key: 'reason',
      heading: t('payments.reason'),
      cell: ({ reason }) => (reason === null ? '—' : t(`payments.reasons.${reason}`))
    },
    { key: 'result', heading: t('payments.result'), cell: ({ result }) => t(`payments.results.${result}`) },
    { key: 'amount', heading: t('payments.amount'), cell: ({ amount }) => amountText(t, amount) },
    { key: 'mode', heading: t('columns.mode'), cell: ({ mode }) => <ModeBadge mode={mode} /> }
  ]
}
