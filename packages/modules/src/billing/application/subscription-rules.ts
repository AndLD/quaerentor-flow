import {
  PLAN_PERIOD,
  type PaymentMode,
  type PlanPeriod,
  SUBSCRIPTION_STATE,
  type SubscriptionState
} from '@quaerentor/contracts'

// The rules of a subscription (billing, Payments), each in one small function, so that what the test payments of 17.1 may change is changed in
// one place.

/** Why a subscription ended, kept for the admins and the reports (17.8). */
export const END_REASON = {
  /** The gateway ended it: a cancellation ran out, or the tries of a failed renewal ended. */
  Gateway: 'gateway',
  Refund: 'refund',
  Dispute: 'dispute',
  /** The user asked to delete the account: cancelled at once (and a checkout paid after that). */
  Deletion: 'deletion',
  /** A second checkout of an account that holds a subscription was paid: ended at once, its payment given back by an admin. */
  Duplicate: 'duplicate',
  /** An admin ended their own test subscription at once on the page of test payments (17.15). */
  TestEnded: 'test-ended'
} as const
export type EndReason = (typeof END_REASON)[keyof typeof END_REASON]

/** A subscription as the service keeps it. */
export interface StoredSubscription {
  readonly id: string
  /** Nothing once the user's account is erased: the record stays for the accounts. */
  readonly userId: string | null
  /** The gateway it is at, and its ids there (record 0009: two gateways may serve at once). */
  readonly gateway: string
  readonly gatewaySubscriptionId: string
  readonly gatewayCustomerId: string | null
  /** Test or live, from its first event (17.15). */
  readonly mode: PaymentMode
  /** The price it pays, which a later change of the catalog never reaches (Q29). */
  readonly priceId: string
  readonly planId: string
  readonly period: PlanPeriod
  readonly state: SubscriptionState
  readonly periodEnd: Date | null
  /** A smaller plan or a shorter period that begins at the end of the paid period, which the service asks of the gateway then. */
  readonly nextPriceId: string | null
  /** When the gateway made the newest event applied to it: an older one never undoes it. */
  readonly lastEventAt: Date
  readonly startedAt: Date
  readonly endedAt: Date | null
  readonly endReason: EndReason | null
}

/** Whether a subscription in this state holds a plan: every state but the ended one. */
export const holdsPlan = (state: SubscriptionState): boolean => state !== SUBSCRIPTION_STATE.Ended

/**
 * Whether an event made at a time changes a subscription: not once it has ended (an end is final, and a new subscription is bought anew), and not
 * when it is older than the newest event applied, so that the events may come in any order.
 */
export const eventApplies = (subscription: StoredSubscription, occurredAt: Date): boolean =>
  holdsPlan(subscription.state) && occurredAt.getTime() >= subscription.lastEventAt.getTime()

/** A plan of a period with the price of a month of that plan, which orders the plans by size. */
export interface SizedPlan {
  readonly monthCents: number
  readonly period: PlanPeriod
}

/**
 * Whether a change goes to a bigger plan, which begins at once with the difference paid (billing, Payments): a plan whose month costs more, or
 * the same plan for a year instead of a month. Anything else is smaller and waits for the end of the paid period.
 */
export function isBigger(from: SizedPlan, to: SizedPlan): boolean {
  if (to.monthCents !== from.monthCents) return to.monthCents > from.monthCents
  return from.period === PLAN_PERIOD.Month && to.period === PLAN_PERIOD.Year
}

/**
 * How long before the end of the paid period a waiting smaller plan is asked of the gateway, which changes a plan at once with no charge. The
 * documentation does not say how early the gateway charges a renewal, so the safe side for the buyer is taken: a day ahead, so that the renewal is
 * never charged at the bigger price; the last day of the period is then on the smaller plan, at no cost to the buyer. Not proved: the test
 * payments on production (17.15) may shorten it.
 */
export const SMALLER_PLAN_LEAD_MS = 24 * 60 * 60 * 1000
