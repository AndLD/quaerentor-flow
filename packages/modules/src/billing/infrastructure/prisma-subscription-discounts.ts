import type { PaymentMode, PlanPeriod } from '@quaerentor/contracts'
import { PAYMENT_REASON, PAYMENT_RESULT, type PromoKind, type PromoSpan } from '@quaerentor/contracts'
import type { Prisma } from '../../generated/prisma/client.js'
import { type HeldDiscount, runningDiscount } from '../application/subscription-discounts.js'

/** What the discount of a subscription needs of it. */
export interface DiscountedSubscription {
  readonly id: string
  readonly gateway: string
  readonly gatewaySubscriptionId: string
  readonly mode: PaymentMode
  readonly period: PlanPeriod
  readonly priceCents: number
}

type Reader = Pick<Prisma.TransactionClient, 'promoUse' | 'billingPayment'>

/** The payments that count against a discount: the first one and the renewals, taken; the difference a bigger plan charges is not one of its payments. */
const COUNTED = [PAYMENT_REASON.First, PAYMENT_REASON.Renewal]

/**
 * The discount each of some subscriptions runs under, by the subscription's id; none is in the map for one that runs under none (task 17.5's promo
 * codes, read here and never written). A subscription has the code of its checkout, and the payments it has made since that checkout count against it.
 */
export async function discountsOf(
  client: Reader,
  subscriptions: readonly DiscountedSubscription[]
): Promise<Map<string, HeldDiscount>> {
  const found = new Map<string, HeldDiscount>()
  if (subscriptions.length === 0) return found
  const uses = await client.promoUse.findMany({
    where: { state: 'used', subscriptionId: { in: subscriptions.map(({ id }) => id) } },
    select: {
      subscriptionId: true,
      createdAt: true,
      code: { select: { code: true, kind: true, value: true, span: true, payments: true } }
    }
  })
  if (uses.length === 0) return found
  // The query asked for the uses of these subscriptions alone, so each use names one of them
  const mine = new Map(subscriptions.map((each) => [each.id, each]))
  const used = new Set(uses.map(({ subscriptionId }) => subscriptionId))
  const payments = await client.billingPayment.findMany({
    where: {
      gatewaySubscriptionId: {
        in: subscriptions.filter(({ id }) => used.has(id)).map(({ gatewaySubscriptionId }) => gatewaySubscriptionId)
      },
      result: PAYMENT_RESULT.Paid,
      reason: { in: COUNTED }
    },
    select: { gateway: true, gatewaySubscriptionId: true, mode: true, occurredAt: true }
  })
  for (const use of uses) {
    const subscription = mine.get(use.subscriptionId as string) as DiscountedSubscription
    const paidSince = payments.filter(
      (each) =>
        each.gateway === subscription.gateway &&
        each.gatewaySubscriptionId === subscription.gatewaySubscriptionId &&
        each.mode === subscription.mode &&
        each.occurredAt >= use.createdAt
    ).length
    const running = runningDiscount(
      { ...use.code, kind: use.code.kind as PromoKind, span: use.code.span as PromoSpan },
      subscription.period,
      subscription.priceCents,
      paidSince
    )
    if (running !== null) found.set(subscription.id, running)
  }
  return found
}
