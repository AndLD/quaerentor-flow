import {
  type AdminBillingEvent,
  type AdminSubscription,
  BILLING_EVENTS_SHOWN,
  BILLING_PAGE_SIZE,
  type BillingList,
  type BillingSearch,
  type PaymentMode,
  type PlanPeriod,
  type SubscriptionState,
  type UserBilling
} from '@quaerentor/contracts'
import { failed, type Result, succeeded } from '@quaerentor/kernel'

/** The token of `AdminBilling` among the providers. */
export const ADMIN_BILLING = Symbol('AdminBilling')

/** A subscription as the admins' page reads it: what it is, who holds it, and the price and the plan it waits for, named. */
export interface SubscriptionRecord {
  readonly id: string
  readonly user: { readonly id: string; readonly email: string | null } | null
  readonly gateway: string
  readonly gatewaySubscriptionId: string
  readonly gatewayCustomerId: string | null
  readonly mode: PaymentMode
  readonly planId: string
  readonly period: PlanPeriod
  readonly state: SubscriptionState
  readonly price: { readonly amountCents: number; readonly currency: string }
  readonly periodEnd: Date | null
  readonly next: { readonly planId: string; readonly period: PlanPeriod } | null
  readonly startedAt: Date
  readonly endedAt: Date | null
  readonly endReason: string | null
}

/** An event the gateway told, as the admins' page reads it: no raw body, which holds what the gateway sent. */
export interface EventRecord {
  readonly id: string
  readonly gateway: string
  readonly gatewaySubscriptionId: string
  readonly kind: string
  readonly gatewayKind: string
  readonly mode: PaymentMode
  readonly occurredAt: Date
  readonly handledAt: Date | null
  readonly outcome: string | null
}

/** What a search of the subscriptions asks of the store. */
export interface SubscriptionQuery {
  readonly mode: PaymentMode
  readonly state?: SubscriptionState
  /** A part of the user's email, without regard to the case. */
  readonly email?: string
  /** The place the page starts after: the time a subscription began, and its id. */
  readonly after?: { readonly startedAt: Date; readonly id: string }
}

/** Where the admins' page reads the billing from: only reads, and nothing that the gateway holds secret. */
export interface AdminBillingStore {
  /** The subscriptions that answer a query, the newest first, at most a number of them. */
  search(query: SubscriptionQuery, most: number): Promise<readonly SubscriptionRecord[]>
  /** A user as the page names them, with the plan they hold; nothing when there is none. */
  user(userId: string): Promise<{ id: string; email: string | null; plan: string } | null>
  /** Every subscription of a user, in both modes, the newest first. */
  subscriptionsOf(userId: string): Promise<readonly SubscriptionRecord[]>
  /** The newest events of some subscriptions (each by its gateway and its id there), at most a number of them. */
  eventsOf(
    subscriptions: readonly { gateway: string; gatewaySubscriptionId: string }[],
    most: number
  ): Promise<readonly EventRecord[]>
}

const subscriptionOf = (record: SubscriptionRecord): AdminSubscription => ({
  ...record,
  periodEnd: record.periodEnd?.toISOString() ?? null,
  startedAt: record.startedAt.toISOString(),
  endedAt: record.endedAt?.toISOString() ?? null
})

const eventOf = (record: EventRecord): AdminBillingEvent => ({
  ...record,
  occurredAt: record.occurredAt.toISOString(),
  handledAt: record.handledAt?.toISOString() ?? null
})

/**
 * What the admins see of the subscriptions and the payments (task 17.8), to help a user: read only, a mode at a time in the list and each marked in
 * a user's page, and nothing that holds a secret (the service holds no card, and the body of an event as it came is never given).
 */
export class AdminBilling {
  constructor(private readonly store: AdminBillingStore) {}

  /** A page of the subscriptions of one mode, the newest first. */
  async search({ mode, state, email, after }: BillingSearch): Promise<BillingList> {
    const found = await this.store.search(
      {
        mode,
        ...(state !== undefined && { state }),
        ...(email !== undefined && { email }),
        ...(after !== undefined && { after: { startedAt: new Date(after.startedAt), id: after.id } })
      },
      BILLING_PAGE_SIZE + 1
    )
    const page = found.slice(0, BILLING_PAGE_SIZE)
    const last = page.at(-1)
    return {
      subscriptions: page.map(subscriptionOf),
      next:
        found.length > BILLING_PAGE_SIZE && last !== undefined
          ? { startedAt: last.startedAt.toISOString(), id: last.id }
          : null
    }
  }

  /** One user's plan, subscriptions and the newest events of them; nothing for a user who is not there. */
  async ofUser(userId: string): Promise<Result<UserBilling, 'no-such-user'>> {
    const user = await this.store.user(userId)
    if (user === null) return failed('no-such-user')
    const subscriptions = await this.store.subscriptionsOf(userId)
    const events = await this.store.eventsOf(subscriptions, BILLING_EVENTS_SHOWN)
    return succeeded({
      user: { id: user.id, email: user.email },
      plan: user.plan,
      subscriptions: subscriptions.map(subscriptionOf),
      events: events.map(eventOf)
    })
  }
}
