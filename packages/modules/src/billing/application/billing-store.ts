import type { BuyingPosition, PaymentMode } from '@quaerentor/contracts'
import type { StoredSubscription } from './subscription-rules.js'
import type { StoredPayment } from './billing-payments.js'
import type { GatewayEvent } from './payment-gateway.js'

/** A checkout the service asked the gateway for: its id, which the gateway hands back with the subscription, the buyer and the price shown. */
export interface StoredCheckout {
  readonly id: string
  readonly userId: string | null
  readonly priceId: string
  readonly gateway: string
  /** Test or live, as the gateway answered the checkout. */
  readonly mode: PaymentMode
  readonly createdAt: Date
}

/** An event of the gateway, stored before it is answered: its raw body for the comparisons and the admins, and what it says in the service's words. */
export interface EventToKeep {
  readonly gateway: string
  readonly event: GatewayEvent
  readonly rawBody: string
  readonly receivedAt: Date
}

/** A stored event, by its gateway and its id there. */
export interface EventKey {
  readonly gateway: string
  readonly id: string
}

/** What became of a handled event, kept with it. */
export const EVENT_OUTCOME = {
  Applied: 'applied',
  /** Older than what the subscription knows, or the subscription has ended: nothing changed. */
  Older: 'older',
  /** No checkout of the service made the subscription, so no buyer is known (the daily comparison of 17.12 looks at it). */
  NoBuyer: 'no-buyer',
  /** The event concerns no subscription, or nothing the service acts on. */
  Nothing: 'nothing'
} as const
export type EventOutcome = (typeof EVENT_OUTCOME)[keyof typeof EVENT_OUTCOME]

/** The switch of buying as it is kept: nothing changed it before its first setting, and it is closed then. */
export interface StoredBuying {
  readonly position: BuyingPosition
  readonly tagId: string | null
  readonly changedAt: Date | null
  readonly changedBy: { readonly id: string; readonly email: string | null } | null
}

/**
 * The part of the store one `Subscriptions` reads (17.15): the subscriptions of its mode, and the events and the waiting plans of its gateway, so
 * that the live store's subscriptions never see a test one, nor the other way round.
 */
export interface BillingScope {
  readonly gateway: string
  readonly mode: PaymentMode
}

/** A stored event as the page of test payments shows it (17.15): what the gateway sent, and what the service made of it. */
export interface StoredEvent {
  readonly id: string
  readonly gatewayKind: string
  readonly kind: string
  readonly occurredAt: Date
  readonly receivedAt: Date
  readonly outcome: EventOutcome | null
  /** The body as the gateway sent it (or as the service made it, for an event made for a test). */
  readonly rawBody: string
  /** The event in the service's words. */
  readonly event: GatewayEvent
}

/** What one handling of an event may read and write, in one transaction of the store. */
export interface BillingUnit {
  /** Holds a subscription for the rest of the transaction and reads it as it is now; it throws for one that is not there. */
  current(subscription: StoredSubscription): Promise<StoredSubscription>
  /** Holds the subscription of the gateway for the rest of the transaction, so two events of one subscription are handled one after the other. */
  lockSubscription(gateway: string, gatewaySubscriptionId: string): Promise<void>
  /** Takes an event that no handling took yet, and marks it taken; nothing when it was handled already or is not stored. */
  claimEvent(key: EventKey, at: Date): Promise<GatewayEvent | null>
  /** Writes what became of a taken event. */
  noteOutcome(key: EventKey, outcome: EventOutcome): Promise<void>
  checkout(id: string): Promise<StoredCheckout | null>
  subscription(gateway: string, gatewaySubscriptionId: string): Promise<StoredSubscription | null>
  /** Makes or replaces a subscription, by its id. */
  saveSubscription(subscription: StoredSubscription): Promise<void>
  /** The subscriptions of a user that hold a plan, in the store's mode. */
  heldBy(userId: string): Promise<readonly StoredSubscription[]>
  /**
   * A payment confirmed a checkout: the use of a promo code that the checkout held becomes a use of it, with the subscription it made and the mode of
   * the payment; nothing when the checkout held none, or when it was confirmed before (task 17.5).
   */
  confirmPromoUse(checkoutId: string, subscriptionId: string, mode: PaymentMode, at: Date): Promise<void>
  /** The code of the promo code that a subscription still runs under, at the time of a payment; nothing when it runs under none (task 17.8's notice of a renewal). */
  discountCodeOf(subscriptionId: string): Promise<string | null>
  /** Whether an account is there and not being deleted. */
  accountOpen(userId: string): Promise<boolean>
  /** Writes a payment the gateway told of, once: nothing when its event, or its transaction with the same result, was written before. */
  savePayment(payment: StoredPayment): Promise<void>
  /**
   * Sets the plan of a user to the biggest of what they hold, else Free (`planToHold`), at a time; nothing for a user who is not there any more.
   * The only way a plan is written: a subscription, a gift of an admin and the trial all go through it.
   */
  followPlan(userId: string, at: Date): Promise<void>
}

/** The store of the billing: the checkouts, the events of the gateway, the subscriptions and the switch of buying. */
export interface BillingStore {
  keepCheckout(checkout: StoredCheckout): Promise<void>
  /** Stores an event once; false when an event of that id was stored before (a delivery that came again). */
  keepEvent(event: EventToKeep): Promise<boolean>
  /** The events of the store's gateway received before a time that no handling took yet, oldest first, at most a number of them. */
  unhandledEvents(receivedBefore: Date, most: number): Promise<readonly EventKey[]>
  /** The subscriptions of a user that hold a plan in the store's mode, newest first. */
  heldBy(userId: string): Promise<readonly StoredSubscription[]>
  /**
   * The events of the store's gateway that concern a user: of a subscription of theirs there, or of a checkout of theirs there; newest first, at
   * most a number of them (17.15).
   */
  eventsOf(userId: string, most: number): Promise<readonly StoredEvent[]>
  /** The plan an admin gave a user, while it is in force at a time (17.6), or nothing. */
  givenPlanOf(userId: string, at: Date): Promise<string | null>
  /** The active subscriptions of the store's gateway with a smaller plan waiting whose paid period ends between two times, at most a number of them. */
  withNextDue(periodEndAfter: Date, periodEndBefore: Date, most: number): Promise<readonly StoredSubscription[]>
  /**
   * The subscriptions of a gateway in a mode that hold a plan, in the order of their ids and after the given id (from the start for none), at most a
   * number of them: the daily comparison of 17.12 reads them a page at a time.
   */
  heldAt(
    gateway: string,
    mode: PaymentMode,
    afterId: string | null,
    most: number
  ): Promise<readonly StoredSubscription[]>
  /** The gateway's ids of every subscription kept for a gateway in a mode, ended or not. */
  gatewayIdsOf(gateway: string, mode: PaymentMode): Promise<readonly string[]>
  /** Runs a piece of work in one transaction. */
  transaction<T>(work: (unit: BillingUnit) => Promise<T>): Promise<T>
  buying(): Promise<StoredBuying>
  saveBuying(position: BuyingPosition, tagId: string | null, adminId: string, at: Date): Promise<void>
}
