import {
  type AdminBillingEvent,
  type AdminPayment,
  type AdminSubscription,
  BILLING_EVENTS_SHOWN,
  BILLING_PAGE_SIZE,
  type BillingList,
  type BillingSearch,
  type BillingTotals,
  PAYMENT_MODE,
  type PaymentList,
  type PaymentMode,
  type PaymentReason,
  type PaymentResult,
  type PaymentSearch,
  type PlanPeriod,
  PLAN_PERIOD,
  PRICE_CURRENCY,
  SUBSCRIPTION_STATE,
  type SubscriptionState,
  type UserBilling,
  MONTHS_OF_A_YEAR
} from '@quaerentor/contracts'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import type { HeldDiscount } from './subscription-discounts.js'

/** The token of `AdminBilling` among the providers. */
export const ADMIN_BILLING = Symbol('AdminBilling')

interface Money {
  readonly amountCents: number
  readonly currency: string
}

interface Holder {
  readonly id: string
  readonly email: string | null
}

/** A subscription as the admins' page reads it: what it is, who holds it, and the price and the plan it waits for, named. */
export interface SubscriptionRecord {
  readonly id: string
  readonly user: Holder | null
  readonly gateway: string
  readonly gatewaySubscriptionId: string
  readonly gatewayCustomerId: string | null
  readonly mode: PaymentMode
  readonly planId: string
  readonly period: PlanPeriod
  readonly state: SubscriptionState
  readonly price: Money
  /** The discount it runs under, with what it takes off each discounted payment. */
  readonly discount: HeldDiscount | null
  readonly periodEnd: Date | null
  readonly next: { readonly planId: string; readonly period: PlanPeriod; readonly price: Money } | null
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

/** A payment as the admins' page reads it. */
export interface PaymentRecord {
  readonly id: string
  readonly user: Holder | null
  readonly gatewaySubscriptionId: string
  readonly planId: string | null
  readonly period: PlanPeriod | null
  readonly reason: PaymentReason | null
  readonly result: PaymentResult
  readonly amountCents: number | null
  readonly currency: string | null
  readonly mode: PaymentMode
  readonly occurredAt: Date
}

/** Whose rows a search asks for: a user by their id, or by a part of their email. */
export type UserFilter = { readonly id: string } | { readonly email: string }

/** What a search of the subscriptions asks of the store. */
export interface SubscriptionQuery {
  readonly mode: PaymentMode
  readonly state?: SubscriptionState
  readonly plan?: string
  readonly period?: PlanPeriod
  readonly user?: UserFilter
  /** The place the page starts after: the time a subscription began, and its id. */
  readonly after?: { readonly startedAt: Date; readonly id: string }
}

/** What a search of the payments asks of the store. */
export interface PaymentQuery {
  readonly mode: PaymentMode
  readonly result?: PaymentResult
  /** From the start of this moment, and until it (not included). */
  readonly from?: Date
  readonly until?: Date
  readonly user?: UserFilter
  readonly after?: { readonly at: Date; readonly id: string }
}

/** What the totals need of each subscription of the live mode that holds a plan. */
export interface HeldRecord {
  readonly userId: string | null
  readonly state: SubscriptionState
  readonly period: PlanPeriod
  readonly price: Money
  /** The discount it runs under: the payments it takes off, that the income of a month counts without. */
  readonly discount: HeldDiscount | null
}

/** Where the admins' page reads the billing from: only reads, and nothing that the gateway holds secret. */
export interface AdminBillingStore {
  /** The subscriptions that answer a query, the newest first, at most a number of them. */
  search(query: SubscriptionQuery, most: number): Promise<readonly SubscriptionRecord[]>
  /** The payments that answer a query, the newest first, at most a number of them. */
  searchPayments(query: PaymentQuery, most: number): Promise<readonly PaymentRecord[]>
  /** The subscriptions of the live mode that hold a plan (every state but the ended one). */
  held(mode: PaymentMode): Promise<readonly HeldRecord[]>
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

/** The most a search of the payments answers at once: as many as the list of the subscriptions. */
const PAYMENTS_PAGE_SIZE = BILLING_PAGE_SIZE

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A user as a search names them: an id, or a part of an email. */
const userFilterOf = (user: string | undefined): { user: UserFilter } | Record<string, never> =>
  user === undefined ? {} : { user: UUID.test(user) ? { id: user.toLowerCase() } : { email: user } }

/**
 * The next payment of a subscription: the price it pays (the waiting smaller plan's, when there is one), on the day its paid period ends. Nothing for
 * one that is not active: a renewal that failed is tried again by the gateway on days of its own, and an ending or an ended one pays nothing more.
 */
const nextPaymentOf = (record: SubscriptionRecord): AdminSubscription['nextPayment'] => {
  if (record.state !== SUBSCRIPTION_STATE.Active) return null
  const at = record.periodEnd?.toISOString() ?? null
  if (record.next !== null) return { ...record.next.price, at }
  // A discount that still runs takes its share off the payment that comes
  const { amountCents, currency } = record.price
  return { amountCents: amountCents - (record.discount?.offCents ?? 0), currency, at }
}

const subscriptionOf = ({ discount, ...record }: SubscriptionRecord): AdminSubscription => ({
  ...record,
  discount:
    discount === null
      ? null
      : { code: discount.code, kind: discount.kind, value: discount.value, paymentsLeft: discount.paymentsLeft },
  periodEnd: record.periodEnd?.toISOString() ?? null,
  startedAt: record.startedAt.toISOString(),
  endedAt: record.endedAt?.toISOString() ?? null,
  nextPayment: nextPaymentOf({ ...record, discount })
})

const eventOf = (record: EventRecord): AdminBillingEvent => ({
  ...record,
  occurredAt: record.occurredAt.toISOString(),
  handledAt: record.handledAt?.toISOString() ?? null
})

const paymentOf = (record: PaymentRecord): AdminPayment => ({
  id: record.id,
  user: record.user,
  gatewaySubscriptionId: record.gatewaySubscriptionId,
  planId: record.planId,
  period: record.period,
  reason: record.reason,
  result: record.result,
  amount:
    record.amountCents === null || record.currency === null
      ? null
      : { amountCents: record.amountCents, currency: record.currency },
  mode: record.mode,
  at: record.occurredAt.toISOString()
})

/**
 * The three totals of the live mode (task 17.8). The paying users are those who hold a plan by a subscription, an ending one included, since it is paid
 * to the end of its period. The income expected of a month is the price held of each subscription that will renew (an active one, and one whose renewal
 * failed and is tried again) less the discount it still runs under, a yearly one by a twelfth, and not the ending ones; only the prices in the service's currency are added. The renewals that
 * failed and are tried again are the open failed payments. A plan an admin gave and a trial are no subscription, so they count nowhere.
 */
export function totalsOf(held: readonly HeldRecord[]): BillingTotals {
  const renewing = held.filter(
    ({ state, price }) =>
      price.currency === PRICE_CURRENCY && (state === SUBSCRIPTION_STATE.Active || state === SUBSCRIPTION_STATE.PastDue)
  )
  const income = renewing.reduce((sum, { period, price, discount }) => {
    const pays = price.amountCents - (discount?.offCents ?? 0)
    return sum + (period === PLAN_PERIOD.Year ? pays / MONTHS_OF_A_YEAR : pays)
  }, 0)
  return {
    payingUsers: new Set(held.flatMap(({ userId }) => (userId === null ? [] : [userId]))).size,
    monthlyIncome: { amountCents: Math.round(income), currency: PRICE_CURRENCY },
    failedOpen: held.filter(({ state }) => state === SUBSCRIPTION_STATE.PastDue).length
  }
}

/**
 * What the admins see of the subscriptions and the payments (task 17.8), to help a user: read only, a mode at a time in the lists and each marked in
 * a user's page, and nothing that holds a secret (the service holds no card, and the body of an event as it came is never given).
 */
export class AdminBilling {
  constructor(private readonly store: AdminBillingStore) {}

  /** A page of the subscriptions of one mode, the newest first. */
  async search({ mode, state, plan, period, user, after }: BillingSearch): Promise<BillingList> {
    const found = await this.store.search(
      {
        mode,
        ...(state !== undefined && { state }),
        ...(plan !== undefined && { plan }),
        ...(period !== undefined && { period }),
        ...userFilterOf(user),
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

  /** A page of the payments of one mode, the newest first. */
  async searchPayments({ mode, result, from, to, user, after }: PaymentSearch): Promise<PaymentList> {
    const found = await this.store.searchPayments(
      {
        mode,
        ...(result !== undefined && { result }),
        ...(from !== undefined && { from: new Date(`${from}T00:00:00.000Z`) }),
        ...(to !== undefined && { until: new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000) }),
        ...userFilterOf(user),
        ...(after !== undefined && { after: { at: new Date(after.at), id: after.id } })
      },
      PAYMENTS_PAGE_SIZE + 1
    )
    const page = found.slice(0, PAYMENTS_PAGE_SIZE)
    const last = page.at(-1)
    return {
      payments: page.map(paymentOf),
      next:
        found.length > PAYMENTS_PAGE_SIZE && last !== undefined
          ? { at: last.occurredAt.toISOString(), id: last.id }
          : null
    }
  }

  /** The totals of the live mode. */
  async totals(): Promise<BillingTotals> {
    return totalsOf(await this.store.held(PAYMENT_MODE.Live))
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
