import type { PaymentMode, PlanPeriod } from '@quaerentor/contracts'
import { isRenewal } from './billing-notices.js'
import { GATEWAY_EVENT, type GatewayEvent, type GatewayEventKind } from './payment-gateway.js'
import type { StoredSubscription } from './subscription-rules.js'

// The payments the gateway told of (task 17.8), one row for each event that is a payment's, written by the handler of the events in the transaction that
// handles the event: so once for each, whatever the gateway repeats. What the admins' page lists of them is what the gateway says was charged, never the
// price of a plan in its place.

/** The result of a payment, as the gateway told it. */
export const PAYMENT_RESULT = { Paid: 'paid', Failed: 'failed', Refunded: 'refunded', Disputed: 'disputed' } as const
export type PaymentResult = (typeof PAYMENT_RESULT)[keyof typeof PAYMENT_RESULT]

/** What a payment that was taken was for. */
export const PAYMENT_REASON = { First: 'first', Renewal: 'renewal', Difference: 'difference' } as const
export type PaymentReason = (typeof PAYMENT_REASON)[keyof typeof PAYMENT_REASON]

/** A payment as the service keeps it. */
export interface StoredPayment {
  readonly id: string
  readonly gateway: string
  /** The gateway's id of the event that told it. */
  readonly eventId: string
  readonly gatewaySubscriptionId: string
  /** Nothing once the account is erased. */
  readonly userId: string | null
  readonly mode: PaymentMode
  readonly result: PaymentResult
  /** What a payment taken was for; nothing for a payment that failed, and for a refund and a dispute. */
  readonly reason: PaymentReason | null
  /** The gateway's id of the payment, which its events share; nothing where an event names none. */
  readonly transactionId: string | null
  /** What the gateway says was charged (or given back, or disputed); nothing where the event does not tell it, and never the price of a plan. */
  readonly amountCents: number | null
  readonly currency: string | null
  readonly planId: string | null
  readonly period: PlanPeriod | null
  readonly occurredAt: Date
}

const RESULT_OF_KIND: Partial<Record<GatewayEventKind, PaymentResult>> = {
  [GATEWAY_EVENT.Paid]: PAYMENT_RESULT.Paid,
  [GATEWAY_EVENT.PaymentFailed]: PAYMENT_RESULT.Failed,
  [GATEWAY_EVENT.Refunded]: PAYMENT_RESULT.Refunded,
  [GATEWAY_EVENT.Disputed]: PAYMENT_RESULT.Disputed
}

/**
 * What a payment taken was for: the first payment of a subscription the event makes; a renewal when the end of the paid period moved by a period; else
 * the difference a bigger plan charges (a payment on a subscription that is not renewed).
 */
const reasonOf = (before: StoredSubscription | null, after: StoredSubscription, event: GatewayEvent): PaymentReason => {
  if (before === null) return PAYMENT_REASON.First
  return isRenewal(before, after, event) ? PAYMENT_REASON.Renewal : PAYMENT_REASON.Difference
}

/**
 * The payment an event is about, for a subscription as it was (`before`, nothing for a new one) and is now (`after`). Nothing for an event that is no
 * payment's, and for one that the comparison of 17.12 made of what it read, which is no payment.
 */
export function paymentOf(
  event: GatewayEvent,
  before: StoredSubscription | null,
  after: StoredSubscription,
  gateway: string,
  id: string
): StoredPayment | null {
  const result = RESULT_OF_KIND[event.kind]
  const paid = event.payment
  if (result === undefined || paid === undefined || paid === null || event.subscription === null) return null
  return {
    id,
    gateway,
    eventId: event.id,
    gatewaySubscriptionId: event.subscription.subscriptionId,
    userId: after.userId,
    mode: event.mode,
    result,
    reason: result === PAYMENT_RESULT.Paid ? reasonOf(before, after, event) : null,
    transactionId: paid.transactionId ?? null,
    amountCents: paid.amountCents,
    currency: paid.currency,
    planId: after.planId,
    period: after.period,
    occurredAt: event.occurredAt
  }
}
