import { BUYING, type BuyingPosition, type PaymentMode } from '@quaerentor/contracts'
import type { MemoryPromos } from './memory-promos.js'
import type {
  BillingStore,
  BillingUnit,
  EventKey,
  EventOutcome,
  EventToKeep,
  StoredBuying,
  StoredCheckout,
  StoredEvent
} from '../../src/billing/application/billing-store.js'
import type { StoredPayment } from '../../src/billing/application/billing-payments.js'
import type { GatewayEvent } from '../../src/billing/application/payment-gateway.js'
import { inForceAt, type StoredGrant } from '../../src/billing/application/plan-grants.js'
import { planToHold } from '../../src/billing/application/plan-rule.js'
import { holdsPlan, type StoredSubscription } from '../../src/billing/application/subscription-rules.js'

interface KeptEvent extends EventToKeep {
  handledAt: Date | null
  outcome: EventOutcome | null
}

const keyOf = ({ gateway, id }: EventKey): string => `${gateway}/${id}`

/**
 * The store of the billing in memory, as PostgreSQL keeps it: an event once by its id, taken once, and a transaction that writes nothing when its
 * work throws. The users' plans are a map of its own.
 */
export class MemoryBilling implements BillingStore {
  readonly checkouts = new Map<string, StoredCheckout>()
  readonly events = new Map<string, KeptEvent>()
  readonly subscriptions = new Map<string, StoredSubscription>()
  readonly payments: StoredPayment[] = []
  readonly plans = new Map<string, string>()
  /** The promo uses that payments confirmed, by checkout (task 17.5). */
  /** The code of the discount each subscription (by its id) still runs under, which a test sets. */
  readonly discountCodes = new Map<string, string>()
  readonly promoConfirmed = new Map<string, { subscriptionId: string; mode: PaymentMode; at: Date }>()
  /** The promo codes whose uses the payments confirm, when a test holds them (task 17.5). */
  promos: MemoryPromos | null = null
  /** The plans given by an admin, by id. */
  readonly grants = new Map<string, StoredGrant>()
  /** The accounts erased or being deleted. */
  readonly deleting = new Set<string>()
  private switch: StoredBuying = { position: BUYING.Closed, tagId: null, changedAt: null, changedBy: null }

  keepCheckout(checkout: StoredCheckout): Promise<void> {
    this.checkouts.set(checkout.id, checkout)
    return Promise.resolve()
  }

  keepEvent(event: EventToKeep): Promise<boolean> {
    const key = keyOf({ gateway: event.gateway, id: event.event.id })
    if (this.events.has(key)) return Promise.resolve(false)
    this.events.set(key, { ...event, handledAt: null, outcome: null })
    return Promise.resolve(true)
  }

  unhandledEvents(receivedBefore: Date, most: number): Promise<readonly EventKey[]> {
    return Promise.resolve(
      [...this.events.values()]
        .filter(({ handledAt, receivedAt }) => handledAt === null && receivedAt < receivedBefore)
        .sort((a, b) => a.event.occurredAt.getTime() - b.event.occurredAt.getTime())
        .slice(0, most)
        .map(({ gateway, event }) => ({ gateway, id: event.id }))
    )
  }

  heldBy(userId: string): Promise<readonly StoredSubscription[]> {
    return Promise.resolve(this.held(userId))
  }

  eventsOf(userId: string, most: number): Promise<readonly StoredEvent[]> {
    const ids = new Set(
      [...this.subscriptions.values()]
        .filter((each) => each.userId === userId)
        .map((each) => each.gatewaySubscriptionId)
    )
    const checkouts = new Set([...this.checkouts.values()].filter((each) => each.userId === userId).map(({ id }) => id))
    return Promise.resolve(
      // Newest first: the later stored first where the times are the same
      [...this.events.values()]
        .reverse()
        .filter(
          ({ event }) =>
            ids.has(event.subscription?.subscriptionId ?? '') || checkouts.has(event.subscription?.checkoutId ?? '')
        )
        .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime())
        .slice(0, most)
        .map(({ event, rawBody, receivedAt, outcome }) => ({
          id: event.id,
          gatewayKind: event.gatewayKind,
          kind: event.kind,
          occurredAt: event.occurredAt,
          receivedAt,
          outcome,
          rawBody,
          event
        }))
    )
  }

  givenPlanOf(userId: string, at: Date): Promise<string | null> {
    return Promise.resolve(this.inForceAt(userId, at)?.planId ?? null)
  }

  withNextDue(periodEndAfter: Date, periodEndBefore: Date, most: number): Promise<readonly StoredSubscription[]> {
    return Promise.resolve(
      [...this.subscriptions.values()]
        .filter(
          (each) =>
            each.state === 'active' &&
            each.nextPriceId !== null &&
            each.periodEnd !== null &&
            each.periodEnd > periodEndAfter &&
            each.periodEnd < periodEndBefore
        )
        .slice(0, most)
    )
  }

  heldAt(
    gateway: string,
    mode: PaymentMode,
    afterId: string | null,
    most: number
  ): Promise<readonly StoredSubscription[]> {
    return Promise.resolve(
      [...this.subscriptions.values()]
        .filter(
          (each) =>
            each.gateway === gateway &&
            each.mode === mode &&
            holdsPlan(each.state) &&
            (afterId === null || each.id > afterId)
        )
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .slice(0, most)
    )
  }

  gatewayIdsOf(gateway: string, mode: PaymentMode): Promise<readonly string[]> {
    return Promise.resolve(
      [...this.subscriptions.values()]
        .filter((each) => each.gateway === gateway && each.mode === mode)
        .map((each) => each.gatewaySubscriptionId)
    )
  }

  async transaction<T>(work: (unit: BillingUnit) => Promise<T>): Promise<T> {
    const events = new Map([...this.events].map(([key, event]) => [key, { ...event }]))
    const subscriptions = new Map(this.subscriptions)
    const plans = new Map(this.plans)
    const payments = [...this.payments]
    const confirmed = new Map(this.promoConfirmed)
    const unit: BillingUnit = {
      lockSubscription: () => Promise.resolve(),
      current: ({ id }) => {
        const found = subscriptions.get(id)
        return found === undefined ? Promise.reject(new Error(`No subscription ${id}`)) : Promise.resolve(found)
      },
      claimEvent: (key: EventKey, at: Date): Promise<GatewayEvent | null> => {
        const kept = events.get(keyOf(key))
        if (kept === undefined || kept.handledAt !== null) return Promise.resolve(null)
        kept.handledAt = at
        return Promise.resolve(kept.event)
      },
      noteOutcome: (key, outcome) => {
        const kept = events.get(keyOf(key))
        if (kept !== undefined) kept.outcome = outcome
        return Promise.resolve()
      },
      checkout: (id) => Promise.resolve(this.checkouts.get(id) ?? null),
      subscription: (gateway, gatewaySubscriptionId) =>
        Promise.resolve(
          [...subscriptions.values()].find(
            (each) => each.gateway === gateway && each.gatewaySubscriptionId === gatewaySubscriptionId
          ) ?? null
        ),
      saveSubscription: (subscription) => {
        subscriptions.set(subscription.id, subscription)
        return Promise.resolve()
      },
      heldBy: (userId) => Promise.resolve(this.held(userId, subscriptions)),
      savePayment: (payment) => {
        const again = payments.some(
          (each) =>
            (each.gateway === payment.gateway && each.eventId === payment.eventId) ||
            (payment.transactionId !== null &&
              each.gateway === payment.gateway &&
              each.result === payment.result &&
              each.transactionId === payment.transactionId)
        )
        if (!again) payments.push(payment)
        return Promise.resolve()
      },
      confirmPromoUse: (checkoutId, subscriptionId, mode, at) => {
        if (!confirmed.has(checkoutId)) confirmed.set(checkoutId, { subscriptionId, mode, at })
        return Promise.resolve()
      },
      discountCodeOf: (subscriptionId) => Promise.resolve(this.discountCodes.get(subscriptionId) ?? null),
      accountOpen: (userId) => Promise.resolve(!this.deleting.has(userId)),
      followPlan: (userId, at) => {
        plans.set(userId, this.planHeld(userId, at, subscriptions))
        return Promise.resolve()
      }
    }
    const result = await work(unit)
    this.events.clear()
    events.forEach((event, key) => this.events.set(key, event))
    this.subscriptions.clear()
    subscriptions.forEach((subscription, key) => this.subscriptions.set(key, subscription))
    this.payments.splice(0, this.payments.length, ...payments)
    this.plans.clear()
    plans.forEach((plan, key) => this.plans.set(key, plan))
    confirmed.forEach((use, key) => {
      const subscription = subscriptions.get(use.subscriptionId)
      if (!this.promoConfirmed.has(key) && subscription !== undefined) {
        this.promos?.confirm(key, use.subscriptionId, use.mode, use.at, subscription.period)
      }
      this.promoConfirmed.set(key, use)
    })
    return result
  }

  buying(): Promise<StoredBuying> {
    return Promise.resolve(this.switch)
  }

  saveBuying(position: BuyingPosition, tagId: string | null, adminId: string, at: Date): Promise<void> {
    this.switch = { position, tagId, changedAt: at, changedBy: { id: adminId, email: null } }
    return Promise.resolve()
  }

  /** The one subscription of a user, whatever its state. */
  only(userId: string): StoredSubscription {
    const found = [...this.subscriptions.values()].filter((each) => each.userId === userId)
    if (found.length !== 1) throw new Error(`${String(found.length)} subscriptions of ${userId}`)
    return found[0] as StoredSubscription
  }

  /** The plan a user holds now, by the one rule, from the subscriptions given and the gifts in force. */
  planHeld(
    userId: string,
    at: Date,
    from: Map<string, StoredSubscription> = this.subscriptions,
    gifts: Map<string, StoredGrant> = this.grants
  ): string {
    const subscriptions = this.held(userId, from).map(({ planId }) => planId)
    const given = [...gifts.values()].filter((grant) => grant.userId === userId && inForceAt(grant, at))
    return planToHold([...subscriptions, ...given.map(({ planId }) => planId)])
  }

  private inForceAt(userId: string, at: Date): StoredGrant | undefined {
    return [...this.grants.values()].find((grant) => grant.userId === userId && inForceAt(grant, at))
  }

  private held(userId: string, from: Map<string, StoredSubscription> = this.subscriptions): StoredSubscription[] {
    return [...from.values()]
      .filter((each) => each.userId === userId && holdsPlan(each.state))
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
  }
}
