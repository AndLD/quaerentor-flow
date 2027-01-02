import type { PaymentMode, PlanPeriod, SubscriptionState, TestEventKind, TestOffer } from '@quaerentor/contracts'

/** The token of the `PaymentGateway` port among the providers: the gateway's live store, which the users buy through. */
export const PAYMENT_GATEWAY = Symbol('PaymentGateway')

/** The token of the gateway's test store (17.15), a gateway of its own that the page of test payments alone buys through. */
export const TEST_PAYMENT_GATEWAY = Symbol('TestPaymentGateway')

/** The name a deployment with no gateway gives: no subscription records it, and no call of a gateway is taken. */
export const NO_GATEWAY = 'none'

/** A price to be made at the gateway, in the service's own words: the service's id of the price is the key that makes the call safe to repeat. */
export interface PriceToMake {
  /** The service's id of the price: asking twice with it makes one price, so a retry after a lost answer is harmless. */
  readonly priceId: string
  readonly planId: string
  readonly period: PlanPeriod
  readonly amountCents: number
  readonly currency: string
}

/** What the gateway knows of a price it made: the gateway's name and its own id of the price. */
export interface MadePrice {
  readonly gateway: string
  readonly gatewayPriceId: string
}

/** A plan paid for a period: what the gateway sells, named in the service's words. */
export interface PlanAndPeriod {
  readonly planId: string
  readonly period: PlanPeriod
}

/**
 * A plan for a period at the price the service shows, in cents: the gateway refuses a checkout or a change whose own price differs, so the buyer is
 * never charged more than told.
 */
export interface PricedPlan extends PlanAndPeriod {
  readonly amountCents: number
  readonly currency: string
}

/**
 * The discount of one checkout (task 17.5), worked out by the service, which keeps the promo codes: how many cents come off each payment it applies
 * to (exactly what the buyer was told, so that the gateway charges no other amount), for how many payments (nothing for every one), and until when
 * the checkout may be paid. The gateway makes its own code of it, for that one checkout, for its product and for one use: the buyer never sees it
 * and no one can guess it.
 */
export interface CheckoutDiscount {
  readonly offCents: number
  readonly payments: number | null
  readonly expiresAt: Date
}

/** A checkout to be made: the service's id of it, which the gateway hands back with every event of the subscription it makes, and the price asked. */
export interface CheckoutToMake extends PricedPlan {
  /** The service's id of the checkout: the gateway keeps it with the subscription, and the service finds its buyer by it. */
  readonly checkoutId: string
  /** The buyer's email, which the gateway's page fills in; nothing for an account that has none. */
  readonly email: string | null
  /** Where the buyer comes back to after paying. */
  readonly returnUrl: string
  /**
   * A product of the test store alone that renews every day, in place of the plan's own product (17.15): refused by a live gateway. Its price is the
   * store's, checked against `TEST_OFFERS`; nothing when the plan's own product is sold.
   */
  readonly testOffer: TestOffer | null
  /** A discount the service gives this checkout (a promo code); nothing for a checkout at the price shown. */
  readonly discount?: CheckoutDiscount
}

/** A checkout the gateway made: the address of its page and the mode it takes payments in. */
export interface MadeCheckout {
  readonly url: string
  readonly mode: PaymentMode
}

/** The customer's own page at the gateway, where the card is replaced and the invoices are: an address that holds for a short time. */
export interface MadeCustomerPage {
  readonly url: string
}

/** How a change of plan is paid: the difference for what is left of the period charged at once, or nothing (the change at the end of a period). */
export const CHANGE_CHARGE = { Difference: 'difference', None: 'none' } as const
export type ChangeCharge = (typeof CHANGE_CHARGE)[keyof typeof CHANGE_CHARGE]

/** When a cancellation takes effect: at once (a deletion of the account, a refund) or at the end of the paid period (the user's own). */
export const CANCEL_WHEN = { Now: 'now', PeriodEnd: 'periodEnd' } as const
export type CancelWhen = (typeof CANCEL_WHEN)[keyof typeof CANCEL_WHEN]

/** A subscription as the gateway tells it, in the service's words. */
export interface GatewaySubscription {
  /** The gateway's own id of the subscription and of its customer. */
  readonly subscriptionId: string
  readonly customerId: string | null
  /** The plan and the period it pays for; nothing when the gateway named a product the service does not sell. */
  readonly plan: PlanAndPeriod | null
  readonly state: SubscriptionState
  /** The end of the paid period, when the gateway told it. */
  readonly periodEnd: Date | null
  /** The service's id of the checkout that made it, when the gateway handed it back. */
  readonly checkoutId: string | null
  readonly mode: PaymentMode
  /** The product of the test store alone that it pays for, which renews every day (17.15); nothing for a plan's own product. */
  readonly testOffer: TestOffer | null
}

/**
 * What happened at the gateway, in the service's words. The adapter alone turns the gateway's kinds of event into these:
 * - `paid`: a first payment or a renewal was taken; `paymentFailed`: a renewal failed, and the gateway tries again;
 * - `cancelled`: the subscription ends at the end of the paid period; `ended`: it ended now (a cancellation ran out, the tries ended);
 * - `refunded` and `disputed`: a payment was given back or disputed, which ends the paid plan at once;
 * - `updated`: the subscription changed otherwise (a plan, a period, a resumed cancellation); `other`: nothing the service acts on.
 */
export const GATEWAY_EVENT = {
  Paid: 'paid',
  PaymentFailed: 'paymentFailed',
  Cancelled: 'cancelled',
  Ended: 'ended',
  Refunded: 'refunded',
  Disputed: 'disputed',
  Updated: 'updated',
  Other: 'other'
} as const
export type GatewayEventKind = (typeof GATEWAY_EVENT)[keyof typeof GATEWAY_EVENT]

/**
 * What an event says of a payment, in the service's words: what the gateway says was charged, given back or disputed, and never the price of a plan
 * in its place. An event that does not tell it says so with nothing (`null`), which the admins' page shows as not known.
 */
export interface GatewayPayment {
  readonly amountCents: number | null
  readonly currency: string | null
  /** The gateway's id of the payment itself, which two events of one payment (its checkout and its subscription) share, so that it is counted once; nothing where the event names none. */
  readonly transactionId?: string | null
}

/** An event of the gateway whose signature held, in the service's words. */
export interface GatewayEvent {
  /** The gateway's id of the event: a delivery that comes again carries the same one. */
  readonly id: string
  readonly kind: GatewayEventKind
  /** The gateway's own name of the kind, kept with the event for the admins and the comparisons (17.12). */
  readonly gatewayKind: string
  /** When the gateway made the event: events are taken in any order, and an older one never undoes a newer one. */
  readonly occurredAt: Date
  readonly mode: PaymentMode
  /** The subscription as the event tells it; nothing for an event that concerns none. */
  readonly subscription: GatewaySubscription | null
  /** The payment the event is about (a payment taken, a renewal that failed, a refund, a dispute); nothing for an event that is no payment's. */
  readonly payment?: GatewayPayment | null
}

/** A call as the gateway would make it to the service's route of webhooks: the raw body and the headers that sign it. */
export interface SignedCall {
  readonly body: Buffer
  readonly headers: Readonly<Record<string, string>>
}

/**
 * The start of the id of every event that the service made itself for a test subscription (17.15), so that an event of the gateway and one made
 * here are never taken for each other when the payloads are compared with the gateway's documentation.
 */
export const MADE_HERE = 'made-here-'
/**
 * What a payment of a subscription became at the gateway, when it was not kept: given back (`refunded`) or taken back by the buyer's bank
 * (`disputed`). Both end the paid plan at once, as their webhooks do.
 */
export type PaymentLoss = typeof GATEWAY_EVENT.Refunded | typeof GATEWAY_EVENT.Disputed

/** The gateway refused, or could not be reached: nothing was made or changed there, and the caller changes nothing. */
export class GatewayRefused extends Error {
  constructor(reason: string, options?: { cause: unknown }) {
    super(`The payment gateway refused: ${reason}`, options)
    this.name = 'GatewayRefused'
  }
}

/** A call that claims to be the gateway's but whose signature does not hold, or that cannot be read: it is refused and never stored. */
export class EventRefused extends Error {
  constructor(reason: string) {
    super(`The event is not the gateway's: ${reason}`)
    this.name = 'EventRefused'
  }
}

/**
 * The payment gateway, the seller of record (record 0009), as the service speaks of it: its words only, and nothing of the gateway's SDK, names,
 * states or ids of products (its adapter alone knows them). What the gateway does not do in the service's way (a smaller plan at the end of the
 * period, the trial, the promo codes) the service does itself.
 */
export interface PaymentGateway {
  /** The gateway's name, which a subscription records, so that two gateways may serve at once. */
  readonly name: string
  /**
   * The lowest amount of one payment the gateway takes, in cents: a price below it is refused (Creem: a price is at least $1.00). The service never
   * asks a discount that takes a payment below it; the discount is cut there instead, and the buyer is told the price (task 17.5).
   */
  readonly lowestPaymentCents: number
  /**
   * Whether the gateway changes the plan of a subscription whose discount still lasts. Where it does not, or is not proved to, the service refuses
   * the change and says so, so that nobody is charged more or sooner than told (task 17.5); cancelling works either way.
   */
  readonly changesWhileDiscounted: boolean
  /**
   * The store this gateway speaks to, test or live (17.15 runs both side by side): what it reads is of that mode only. Nothing for a gateway that is
   * not set, which reads nothing.
   */
  readonly mode: PaymentMode | null
  /**
   * Makes the price of a plan for a period and answers how the gateway knows it; nothing when no gateway is set, and the price then waits for one
   * (the service runs with no gateway, and a price made so is marked as not known there). It throws `GatewayRefused` when the gateway says no.
   */
  makePrice(price: PriceToMake): Promise<MadePrice | null>
  /** Makes the page where the buyer pays for a plan; throws `GatewayRefused`, also when the gateway's price is not the one asked. */
  startCheckout(checkout: CheckoutToMake): Promise<MadeCheckout>
  /**
   * Changes the plan or the period of a subscription at once, charging the difference or nothing; throws `GatewayRefused`, also when the gateway's
   * price of the plan is not the one given.
   */
  changePlan(subscriptionId: string, plan: PricedPlan, charge: ChangeCharge): Promise<GatewaySubscription>
  /** Cancels a subscription at once or at the end of the paid period; asking again is harmless. Throws `GatewayRefused`. */
  cancel(subscriptionId: string, when: CancelWhen): Promise<GatewaySubscription>
  /** Reads a subscription as the gateway has it now; nothing when it does not know it. Throws `GatewayRefused`. */
  readSubscription(subscriptionId: string): Promise<GatewaySubscription | null>
  /**
   * The gateway's own ids of every subscription its store holds, for the daily comparison (17.12). It throws `GatewayRefused` when the list cannot be
   * read whole, so that an answer in part is never taken for the whole.
   */
  subscriptionIds(): Promise<readonly string[]>
  /**
   * The subscriptions that have a payment given back or taken back at the gateway, by the gateway's id of each, for the daily comparison (17.12): a
   * refund or a dispute whose webhook was lost. A dispute wins over a refund of the same subscription. Throws `GatewayRefused` when it cannot be read
   * whole.
   */
  paymentLosses(): Promise<ReadonlyMap<string, PaymentLoss>>
  /**
   * Asks for the address of the customer's own page at the gateway, opened on a subscription, where the customer replaces the card and downloads
   * the invoices (task 17.7); the address holds for a short time, so it is asked for at each press and never kept. The service rests on nothing else
   * that page offers. Throws `GatewayRefused`.
   */
  customerPage(customerId: string, subscriptionId: string): Promise<MadeCustomerPage>
  /**
   * Reads a call of the gateway: checks its signature on the raw body with the headers it came with, and turns it into an event. Throws
   * `EventRefused` when the signature does not hold or the body is not an event.
   */
  readEvent(rawBody: Buffer, headers: Readonly<Record<string, string | undefined>>): GatewayEvent
  /**
   * Makes, in the gateway's own shape and signed as the gateway signs, an event that a test card cannot bring about (17.15): a renewal, a failed one,
   * the end of its tries, a refund or a dispute of a subscription of the test store, whose id starts with `MADE_HERE`. It goes to the service
   * through the same route as the gateway's own. Throws `GatewayRefused` for a live gateway, one with no gateway, or a subscription it does not
   * know.
   */
  testEvent(subscriptionId: string, kind: TestEventKind, at: Date): Promise<SignedCall>
}
