import {
  PLAN_END_CAUSE,
  type PlanEndCause,
  PLAN_PERIOD,
  type PlanPeriod,
  SUBSCRIPTION_STATE
} from '@quaerentor/contracts'
import { describeError, NOTIFICATION_KIND, type Notice, type Notifier } from '@quaerentor/kernel'
import { GATEWAY_EVENT, type GatewayEvent } from './payment-gateway.js'
import { END_REASON, holdsPlan, type StoredSubscription } from './subscription-rules.js'

// What a user is told of their plan and payments (task 17.8): a renewal that failed, a renewal that went through, and a paid plan that ended. Each is
// read from what an event changed in a subscription, never from the kind of the event, so a webhook, a webhook that comes twice or late, and the daily
// comparison (17.12) that repairs a lost one all say the same thing once. The trial's notices are 17.4's, and what an admin is told is 17.12's.

/** A notice for a user that one change of a subscription brings. */
export interface BillingNotice {
  readonly userId: string
  readonly notice: Notice
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The days of a period, as a renewal moves the end of the paid period by it. */
const PERIOD_DAYS: Readonly<Record<PlanPeriod, number>> = { [PLAN_PERIOD.Month]: 30, [PLAN_PERIOD.Year]: 365 }

const dayOf = (at: Date | null): string => at?.toISOString() ?? 'none'

/**
 * How far the end of the paid period may be from one period away for the move to be a renewal: a month has 28 to 31 days and a year 365 or 366. A
 * change of plan that the user made is already in the record with the old end of the period, so the next event moves the end by some other span.
 */
const RENEWAL_SLACK_DAYS = 3

/** The name the daily comparison gives the events it makes of what it read (17.12): a repair of a lost renewal is a renewal. */
const COMPARISON = 'comparison'

/**
 * Whether a change of the subscription is a renewal: the same price paid for another period, from a state that holds a plan, the end of the paid
 * period moved by one period, and not by an event that only says the subscription changed (a plan changed), unless the comparison made it.
 */
export const isRenewal = (
  before: StoredSubscription,
  after: StoredSubscription,
  event: Pick<GatewayEvent, 'kind' | 'gatewayKind'>
): boolean => {
  if (after.state !== SUBSCRIPTION_STATE.Active || !holdsPlan(before.state) || before.priceId !== after.priceId) {
    return false
  }
  if (event.kind === GATEWAY_EVENT.Updated && event.gatewayKind !== COMPARISON) return false
  if (before.periodEnd === null || after.periodEnd === null) return false
  const moved = (after.periodEnd.getTime() - before.periodEnd.getTime()) / DAY_MS
  return Math.abs(moved - PERIOD_DAYS[after.period]) <= RENEWAL_SLACK_DAYS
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
export function noticesOf(
  before: StoredSubscription,
  after: StoredSubscription,
  event: Pick<GatewayEvent, 'kind' | 'gatewayKind'>,
  /** The code of the discount that the renewal was taken under, when it was. */
  discount: string | null = null
): readonly BillingNotice[] {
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
  if (isRenewal(before, after, event)) {
    return [
      {
        userId,
        notice: {
          kind: NOTIFICATION_KIND.PlanRenewed,
          params: {
            plan: after.planId,
            period: after.period,
            periodEnd: dayOf(after.periodEnd),
            ...(discount !== null && { discount })
          },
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
