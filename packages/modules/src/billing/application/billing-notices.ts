import { PLAN_PERIOD, type PlanPeriod, SUBSCRIPTION_STATE } from '@quaerentor/contracts'
import { describeError, NOTIFICATION_KIND, type Notice, type Notifier } from '@quaerentor/kernel'
import { END_REASON, holdsPlan, type StoredSubscription } from './subscription-rules.js'

// What a user is told of their plan and payments (task 17.8): a renewal that failed, a renewal that went through, and a paid plan that ended. Each is
// read from what an event changed in a subscription, never from the kind of the event, so a webhook, a webhook that comes twice or late, and the daily
// comparison (17.12) that repairs a lost one all say the same thing once. The trial's notices are 17.4's, and what an admin is told is 17.12's.

/** Why a paid plan ended, as the notice says it; the words of each are the website's. */
export const PLAN_END_CAUSE = {
  /** The tries of a failed renewal ran out. */
  PaymentFailed: 'payment_failed',
  /** The user's own cancellation reached the end of the paid period. */
  Cancelled: 'cancelled',
  Refund: 'refund',
  Dispute: 'dispute',
  /** The gateway ended it, and nothing tells why. */
  Other: 'other'
} as const
export type PlanEndCause = (typeof PLAN_END_CAUSE)[keyof typeof PLAN_END_CAUSE]

/** A notice for a user that one change of a subscription brings. */
export interface BillingNotice {
  readonly userId: string
  readonly notice: Notice
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The days of a period, as a renewal moves the end of the paid period by it. */
const PERIOD_DAYS: Readonly<Record<PlanPeriod, number>> = { [PLAN_PERIOD.Month]: 30, [PLAN_PERIOD.Year]: 365 }

/**
 * How much of a period the end of the paid period must move to be a renewal: a month has 28 to 31 days, and a change of plan that moves the end by
 * less than a period is not a payment for a new one.
 */
const RENEWAL_SHARE = 0.8

const dayOf = (at: Date | null): string => at?.toISOString() ?? 'none'

/** Whether a change of the subscription is a renewal: the same price paid for another period, from a state that holds a plan. */
const renewed = (before: StoredSubscription, after: StoredSubscription): boolean => {
  if (after.state !== SUBSCRIPTION_STATE.Active || !holdsPlan(before.state) || before.priceId !== after.priceId) {
    return false
  }
  if (before.periodEnd === null || after.periodEnd === null) return false
  return after.periodEnd.getTime() - before.periodEnd.getTime() >= RENEWAL_SHARE * PERIOD_DAYS[after.period] * DAY_MS
}

/** Why a plan that was held has ended, from what it was before the end. */
const causeOf = (before: StoredSubscription, after: StoredSubscription): PlanEndCause => {
  if (after.endReason === END_REASON.Refund) return PLAN_END_CAUSE.Refund
  if (after.endReason === END_REASON.Dispute) return PLAN_END_CAUSE.Dispute
  if (before.state === SUBSCRIPTION_STATE.PastDue) return PLAN_END_CAUSE.PaymentFailed
  if (before.state === SUBSCRIPTION_STATE.Ending) return PLAN_END_CAUSE.Cancelled
  return PLAN_END_CAUSE.Other
}

/** What the user's own deletion of the account, or a second checkout ended, is not told: the user asked for the one, and holds a plan through the other. */
const UNTOLD_ENDS: readonly string[] = [END_REASON.Deletion, END_REASON.Duplicate]

/**
 * The notices that a subscription's change from `before` to `after` brings, none for one that changes nothing they tell. Each has a key of the
 * subscription and of the period it is about, so that the same event told twice, or a change the comparison makes after a webhook did, adds nothing.
 */
export function noticesOf(before: StoredSubscription, after: StoredSubscription): readonly BillingNotice[] {
  const userId = after.userId
  if (userId === null) return []
  if (after.state === SUBSCRIPTION_STATE.PastDue && before.state !== SUBSCRIPTION_STATE.PastDue) {
    return [
      {
        userId,
        notice: {
          kind: NOTIFICATION_KIND.PaymentFailed,
          params: { plan: after.planId, period: after.period },
          key: `billing-payment-failed-${after.id}-${dayOf(before.periodEnd)}`
        }
      }
    ]
  }
  if (renewed(before, after)) {
    return [
      {
        userId,
        notice: {
          kind: NOTIFICATION_KIND.PlanRenewed,
          params: { plan: after.planId, period: after.period, periodEnd: dayOf(after.periodEnd) },
          key: `billing-renewed-${after.id}-${dayOf(after.periodEnd)}`
        }
      }
    ]
  }
  const ended = holdsPlan(before.state) && !holdsPlan(after.state)
  if (ended && !UNTOLD_ENDS.includes(after.endReason ?? '')) {
    return [
      {
        userId,
        notice: {
          kind: NOTIFICATION_KIND.PlanEnded,
          params: { plan: before.planId, cause: causeOf(before, after) },
          key: `billing-plan-ended-${after.id}`
        }
      }
    ]
  }
  return []
}

/** What the subscriptions tell the users through: the service's own notifier, in the words of each user's language and by their own settings. */
export interface SubscriptionNotices {
  tell(notices: readonly BillingNotice[]): Promise<void>
}

/** The notices of a deployment or a test that tells none. */
export const NO_NOTICES: SubscriptionNotices = { tell: () => Promise.resolve() }

/** Where a notice that could not be told is written. */
export interface NoticeWarnings {
  warn(message: string): void
}

/**
 * The notices of the billing through the notifier, which follows each user's settings of notifications and writes the website's list, the email and
 * the chat of Telegram as the person chose. One that cannot be told is written and never fails what changed the subscription: the payment is already
 * kept, and the page of the cabinet says the same thing.
 */
export class BillingNotices implements SubscriptionNotices {
  constructor(
    private readonly notifier: Pick<Notifier, 'tell'>,
    private readonly warnings: NoticeWarnings
  ) {}

  async tell(notices: readonly BillingNotice[]): Promise<void> {
    for (const { userId, notice } of notices) {
      try {
        await this.notifier.tell(userId, notice)
      } catch (error) {
        this.warnings.warn(`A notice of ${notice.kind} was not told to ${userId}: ${describeError(error)}`)
      }
    }
  }
}
