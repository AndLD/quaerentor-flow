import {
  type BuyingStatus,
  type Checkout,
  type CustomerPage,
  isBigger,
  monthCentsOf,
  type MySubscription,
  PAYMENT_MODE,
  type PaymentMode,
  PLAN_PERIOD,
  type Subscription,
  SUBSCRIPTION_STATE,
  TEST_EVENT,
  type TestEventKind,
  type TestOffer,
  UNPAID_REGIONS
} from '@quaerentor/contracts'
import { type Clock, describeError, failed, type Result, succeeded } from '@quaerentor/kernel'
import { coversPlan } from './plan-rule.js'
import {
  END_REASON,
  type EndReason,
  eventApplies,
  holdsPlan,
  SMALLER_PLAN_LEAD_MS,
  type StoredSubscription
} from './subscription-rules.js'
import {
  type BillingStore,
  type BillingUnit,
  EVENT_OUTCOME,
  type EventKey,
  type EventOutcome
} from './billing-store.js'
import { paymentOf } from './billing-payments.js'
import { type BillingNotice, isRenewal, NO_NOTICES, noticesOf, type SubscriptionNotices } from './billing-notices.js'
import type { BuyingSwitch } from './buying-switch.js'
import {
  CANCEL_WHEN,
  CHANGE_CHARGE,
  GATEWAY_EVENT,
  GatewayRefused,
  NO_GATEWAY,
  type GatewayEvent,
  type GatewaySubscription,
  type PaymentGateway,
  type PlanAndPeriod,
  type PricedPlan
} from './payment-gateway.js'
import type { PlanCatalog, StoredPrice } from './plan-catalog.js'
import { PROMO_REFUSAL, type PromoCodes, type PromoRefusal, type ReservedPromo } from './promo-codes.js'

/** The plan, the period and the amount of a price, and nothing else of it, as the gateway is asked. */
const pricedOf = ({ planId, period, amountCents, currency }: StoredPrice): PricedPlan => ({
  planId,
  period,
  amountCents,
  currency
})

/** What a change of the user or of the job may write over a subscription. */
type SubscriptionChange = Partial<Pick<StoredSubscription, 'priceId' | 'planId' | 'period' | 'state' | 'nextPriceId'>>

/** The token of `Subscriptions` among the providers: those of the live store, which the users buy through. */
export const SUBSCRIPTIONS = Symbol('Subscriptions')

/**
 * The end of an account's subscriptions in both stores when the account is deleted (17.15): the live store first, whose refusal refuses the deletion;
 * then the test store, whose refusal never holds the deletion back.
 */
export const endingInBothStores = (
  live: Pick<Subscriptions, 'endForDeletion'>,
  test: Pick<Subscriptions, 'endForDeletion'>
): Pick<Subscriptions, 'endForDeletion'> => ({
  endForDeletion: async (userId) => {
    await live.endForDeletion(userId)
    await test.endForDeletion(userId)
  }
})

/** The token of the subscriptions of the gateway's test store (17.15), which the page of test payments alone reaches. */
export const TEST_SUBSCRIPTIONS = Symbol('TestSubscriptions')

/** Why a user's request about a subscription was refused. */
export const BILLING_REFUSAL = {
  BuyingClosed: 'buying-closed',
  SubscriptionExists: 'subscription-exists',
  /** No subscription, or no current price of that plan and period. */
  NotFound: 'not-found',
  /** The subscription is ending, or a renewal of it is tried again. */
  Busy: 'busy',
  /** The user holds a plan for nothing as big as the one asked for: they would pay for what is free (17.6). */
  PlanGiven: 'plan-given',
  GatewayRefused: 'gateway-refused',
  /** The promo code does not work (unknown, off, expired or used up: told alike), or this user used it; or too many wrong codes lately (task 17.5). */
  PromoInvalid: 'promo-invalid',
  PromoUsed: 'promo-used',
  PromoGuesses: 'promo-guesses',
  /** The plan cannot be changed while a promo discount lasts, where the gateway does not change such a subscription (task 17.5). */
  DiscountActive: 'discount-active'
} as const
export type BillingRefusal = (typeof BILLING_REFUSAL)[keyof typeof BILLING_REFUSAL]

/** The buyer of a checkout: the signed-in user. */
export interface Buyer {
  readonly id: string
  readonly email: string | null
}

/** What the subscriptions need of the promo codes (task 17.5): a use held for a checkout, given back, and whether a discount still lasts. */
export type CheckoutPromos = Pick<PromoCodes, 'reserve' | 'release' | 'discountActive'>

/** The refusal of a promo code as the subscriptions tell it. */
const REFUSAL_OF_PROMO: Readonly<Record<PromoRefusal, BillingRefusal>> = {
  [PROMO_REFUSAL.Invalid]: BILLING_REFUSAL.PromoInvalid,
  [PROMO_REFUSAL.Used]: BILLING_REFUSAL.PromoUsed,
  [PROMO_REFUSAL.TooManyGuesses]: BILLING_REFUSAL.PromoGuesses
}

/** What the service tells of itself that the subscriptions need. */
export interface BillingSettings {
  /** Where the buyer comes back to after paying: the website's address and the path of the plans page. */
  readonly returnUrl: string
  /** Where an admin comes back to after a test payment: the page of test payments (17.15). */
  readonly testReturnUrl: string
}

/**
 * The settings of the subscriptions of one store: its mode, which every subscription, checkout and event of it records (17.15), and where the
 * buyer comes back to.
 */
export interface StoreSettings {
  readonly mode: PaymentMode
  readonly returnUrl: string
}

/** What a warning is written to. */
export interface BillingWarnings {
  warn(message: string): void
}

/** How long after it was received a stored event that no handling took is taken by the job: the route hands it on itself first. */
const UNHANDLED_AFTER_MS = 60_000

/** The most events or waiting plans one run of the job takes; the rest wait for the next run. */
const MOST_PER_RUN = 100

/**
 * The subscriptions taken through the payment gateway (task 17.3, record 0009): the checkout, the changes of a plan and the cancellation a user
 * asks for, the gateway's events, stored and then handled once each and in any order, and the plan of the user, whose limits follow it.
 */
export class Subscriptions {
  constructor(
    private readonly store: BillingStore,
    private readonly gateway: PaymentGateway,
    private readonly catalog: Pick<PlanCatalog, 'currentPrice' | 'priceById'>,
    private readonly buying: Pick<BuyingSwitch, 'isOpenFor'>,
    private readonly settings: StoreSettings,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly warnings: BillingWarnings,
    /** The promo codes; none, and no code is taken. */
    private readonly promos: CheckoutPromos | null = null,
    /** What the user is told of a renewal, a failed payment and the end of a paid plan (task 17.8); none by default. */
    private readonly notices: SubscriptionNotices = NO_NOTICES
  ) {}

  /** The turn of each subscription that a change is being made to in this process (`exclusive`). */
  private readonly turns = new Map<string, Promise<void>>()

  /** Whether a person may buy now, and where no payment is taken. */
  async buyingStatus(userId: string | null): Promise<BuyingStatus> {
    return { open: await this.buying.isOpenFor(userId), unpaidRegions: [...UNPAID_REGIONS] }
  }

  /** The user's subscription that holds a plan, or nothing. */
  async mine(userId: string): Promise<MySubscription> {
    const [held] = await this.store.heldBy(userId)
    const given = await this.store.givenPlanOf(userId, this.clock.now())
    return {
      subscription: held === undefined ? null : await this.answerOf(held),
      given: given === null ? null : { planId: given }
    }
  }

  /**
   * The address of the customer's own page at the gateway, opened on the user's subscription, where the card is replaced and the invoices are (task
   * 17.7). Asked at each press, since the address holds for a short time. Refused when the user has no subscription that holds a plan, or the gateway
   * has no customer for it.
   */
  async customerPage(userId: string): Promise<Result<CustomerPage, BillingRefusal>> {
    const [held] = await this.store.heldBy(userId)
    if (held?.gatewayCustomerId == null) return failed(BILLING_REFUSAL.NotFound)
    try {
      return succeeded(await this.gateway.customerPage(held.gatewayCustomerId, held.gatewaySubscriptionId))
    } catch (error) {
      return this.refusedBy(error)
    }
  }

  /** The mode of the store these subscriptions are taken through. */
  get mode(): PaymentMode {
    return this.settings.mode
  }

  /**
   * Makes the gateway's checkout of a plan for a period at its current price: refused while buying is not open for the user, when they hold a
   * plan already (it is changed instead), and for a plan or a period with no current price. A daily product of the test store (`testOffer`, a
   * monthly plan's) is sold by the test store alone.
   */
  async startCheckout(
    buyer: Buyer,
    plan: PlanAndPeriod,
    promoCode?: string,
    testOffer: TestOffer | null = null
  ): Promise<Result<Checkout, BillingRefusal>> {
    if (!(await this.buying.isOpenFor(buyer.id))) return failed(BILLING_REFUSAL.BuyingClosed)
    if ((await this.store.heldBy(buyer.id)).length > 0) return failed(BILLING_REFUSAL.SubscriptionExists)
    if (await this.coveredByGift(buyer.id, plan.planId)) return failed(BILLING_REFUSAL.PlanGiven)
    // A daily product is of the test store alone, and gives a monthly plan; its checkout records the plan's price of a month
    const offerRefused = testOffer !== null && (this.mode !== PAYMENT_MODE.Test || plan.period !== PLAN_PERIOD.Month)
    const price = offerRefused ? null : await this.catalog.currentPrice(plan.planId, plan.period)
    if (price === null) return failed(BILLING_REFUSAL.NotFound)
    const checkoutId = this.newId()
    // A code holds one of its uses for this checkout before the gateway is asked; it is confirmed by the payment, and given back if none is made
    const reserved = promoCode === undefined ? null : await this.reservePromo(buyer, promoCode, price, checkoutId)
    if (reserved !== null && !reserved.ok) return failed(reserved.error)
    try {
      const made = await this.gateway.startCheckout({
        checkoutId,
        planId: price.planId,
        period: price.period,
        amountCents: price.amountCents,
        currency: price.currency,
        email: buyer.email,
        returnUrl: this.settings.returnUrl,
        testOffer,
        ...(reserved !== null && { discount: reserved.value.discount })
      })
      await this.store.keepCheckout({
        id: checkoutId,
        userId: buyer.id,
        priceId: price.id,
        gateway: this.gateway.name,
        mode: made.mode,
        createdAt: this.clock.now()
      })
      return succeeded({ url: made.url })
    } catch (error) {
      if (reserved !== null) await this.promos?.release(checkoutId).catch(() => undefined)
      return this.refusedBy(error)
    }
  }

  /** Takes a promo code's use for a checkout; the refusal is in the subscriptions' words. */
  private async reservePromo(
    buyer: Buyer,
    promoCode: string,
    price: StoredPrice,
    checkoutId: string
  ): Promise<Result<ReservedPromo, BillingRefusal>> {
    if (this.promos === null) return failed(BILLING_REFUSAL.PromoInvalid)
    const reserved = await this.promos.reserve(buyer.id, promoCode, price, checkoutId)
    return reserved.ok ? reserved : failed(REFUSAL_OF_PROMO[reserved.error])
  }

  /**
   * Changes the plan or the period of the user's subscription: a bigger one at once, the difference paid (only while buying is open for them);
   * a smaller one waits for the end of the paid period; the current one takes a waiting change back.
   */
  async change(userId: string, plan: PlanAndPeriod): Promise<Result<MySubscription, BillingRefusal>> {
    const [found] = await this.store.heldBy(userId)
    if (found === undefined) return failed(BILLING_REFUSAL.NotFound)
    // One change of a subscription at a time: two at once would both be charged
    return this.exclusive(found, async (held) => {
      if (held === null) return failed(BILLING_REFUSAL.NotFound)
      return this.changeHeld(userId, held, plan)
    })
  }

  private async changeHeld(
    userId: string,
    held: StoredSubscription,
    plan: PlanAndPeriod
  ): Promise<Result<MySubscription, BillingRefusal>> {
    if (held.state !== SUBSCRIPTION_STATE.Active) return failed(BILLING_REFUSAL.Busy)
    const price = await this.catalog.currentPrice(plan.planId, plan.period)
    if (price === null) return failed(BILLING_REFUSAL.NotFound)
    if (price.planId === held.planId && price.period === held.period) {
      return this.savedAnswer(userId, held, { nextPriceId: null })
    }
    // Where the gateway does not change a subscription with a discount, the plan is not changed while it lasts: nobody is charged more or sooner than told
    if (!this.gateway.changesWhileDiscounted && (await this.promos?.discountActive(held.id)) === true) {
      return failed(BILLING_REFUSAL.DiscountActive)
    }
    if (!(await this.bigger(held, price))) return this.savedAnswer(userId, held, { nextPriceId: price.id })
    if (!(await this.buying.isOpenFor(userId))) return failed(BILLING_REFUSAL.BuyingClosed)
    if (await this.coveredByGift(userId, price.planId)) return failed(BILLING_REFUSAL.PlanGiven)
    try {
      await this.gateway.changePlan(held.gatewaySubscriptionId, pricedOf(price), CHANGE_CHARGE.Difference)
    } catch (error) {
      return this.refusedBy(error)
    }
    return this.savedAnswer(userId, held, {
      priceId: price.id,
      planId: price.planId,
      period: price.period,
      nextPriceId: null
    })
  }

  /** Cancels the user's subscription at the end of the paid period; a waiting smaller plan goes with it. Asking again changes nothing. */
  async cancel(userId: string): Promise<Result<MySubscription, BillingRefusal>> {
    const [found] = await this.store.heldBy(userId)
    if (found === undefined) return failed(BILLING_REFUSAL.NotFound)
    return this.exclusive(found, async (held) => {
      if (held === null) return failed(BILLING_REFUSAL.NotFound)
      if (held.state === SUBSCRIPTION_STATE.Ending) return succeeded(await this.mine(userId))
      try {
        await this.gateway.cancel(held.gatewaySubscriptionId, CANCEL_WHEN.PeriodEnd)
      } catch (error) {
        return this.refusedBy(error)
      }
      return this.savedAnswer(userId, held, { state: SUBSCRIPTION_STATE.Ending, nextPriceId: null })
    })
  }

  /**
   * Cancels every subscription of a user at once, when they ask to delete the account (billing, Payments): the gateway first, so that no renewal
   * is charged after, and the account is on the Free plan. Throws `GatewayRefused`, and the deletion is then not asked.
   */
  async endForDeletion(userId: string): Promise<void> {
    for (const held of await this.store.heldBy(userId)) {
      try {
        await this.gateway.cancel(held.gatewaySubscriptionId, CANCEL_WHEN.Now)
      } catch (error) {
        // A subscription that the gateway ended already (a lost event) is refused a second cancellation: it is ended here too
        const there = await this.gateway.readSubscription(held.gatewaySubscriptionId).catch(() => undefined)
        const gone = there === null || (there !== undefined && !holdsPlan(there.state))
        // A test subscription charges no real money: a refusal of the test store never holds a deletion back
        if (!gone && this.mode !== PAYMENT_MODE.Test) throw error
        if (!gone)
          this.warnings.warn(
            `The test subscription ${held.id} was not cancelled at the test store: ${describeError(error)}`
          )
      }
      await this.end(held, END_REASON.Deletion)
    }
  }

  /**
   * Ends the admin's test subscriptions at once, at the test store and here, so that the account is back on the plan it held without them (17.15);
   * a refusal of the test store is only written, since no real money is charged there. Refused outside the test store.
   */
  async endTest(userId: string): Promise<Result<MySubscription, BillingRefusal>> {
    if (this.mode !== PAYMENT_MODE.Test) return failed(BILLING_REFUSAL.NotFound)
    for (const found of await this.store.heldBy(userId)) {
      await this.exclusive(found, async (held) => {
        if (held === null) return
        await this.gateway.cancel(held.gatewaySubscriptionId, CANCEL_WHEN.Now).catch((error: unknown) => {
          this.warnings.warn(
            `The test subscription ${held.id} was not cancelled at the test store: ${describeError(error)}`
          )
        })
        await this.end(held, END_REASON.TestEnded)
      })
    }
    return succeeded(await this.mine(userId))
  }

  /**
   * Sends, for the admin's own test subscription, an event that a test card cannot bring about (17.15), made by the gateway's adapter in the
   * gateway's shape and signed as the gateway signs: it is taken by `receive` and `handle`, as a webhook is. Refused outside the test store and
   * for an admin with no test subscription.
   */
  async sendTestEvent(userId: string, kind: TestEventKind): Promise<Result<EventOutcome | null, BillingRefusal>> {
    const [held] = await this.store.heldBy(userId)
    if (this.mode !== PAYMENT_MODE.Test || held === undefined) return failed(BILLING_REFUSAL.NotFound)
    let outcome: EventOutcome | null
    try {
      const call = await this.gateway.testEvent(held.gatewaySubscriptionId, kind, this.clock.now())
      outcome = await this.handle(await this.receive(call.body, call.headers))
    } catch (error) {
      return this.refusedBy(error)
    }
    // An end made here (the end of the tries) is not the test store's: the store is told, so that it renews nothing after it
    if (kind === TEST_EVENT.TriesEnded) await this.cancelAtGateway(held)
    return succeeded(outcome)
  }

  /** Whether a gateway is set, whose calls the webhook's route takes. */
  get hasGateway(): boolean {
    return this.gateway.name !== NO_GATEWAY
  }

  /**
   * Takes a call of the gateway: its signature is checked on the raw body (`EventRefused` when it does not hold), and the event is stored, once
   * by its id, before the call is answered. What it says is handled after (`handle`), so that the gateway's call is answered within its time
   * whatever the handling does; a delivery that came again is stored once, and its handling finds it taken.
   */
  async receive(rawBody: Buffer, headers: Readonly<Record<string, string | undefined>>): Promise<EventKey> {
    const event = this.gateway.readEvent(rawBody, headers)
    await this.store.keepEvent({
      gateway: this.gateway.name,
      event,
      rawBody: rawBody.toString('utf8'),
      receivedAt: this.clock.now()
    })
    return { gateway: this.gateway.name, id: event.id }
  }

  /**
   * Handles a stored event once: a second handling of the same id, a replayed delivery or the job that takes what the route left, finds it taken
   * and changes nothing. What could not be handled stays untaken, for the job's next run.
   */
  async handle(key: EventKey): Promise<EventOutcome | null> {
    const ended: StoredSubscription[] = []
    const notices: BillingNotice[] = []
    const outcome = await this.store.transaction(async (unit) => {
      const event = await unit.claimEvent(key, this.clock.now())
      if (event === null) return null
      const result = await this.apply(unit, event, ended, notices)
      await unit.noteOutcome(key, result)
      return result
    })
    // Told once the change is kept: a handling that failed is taken again by the job and tells nothing twice (each notice has its key). A crash between
    // the commit and this line loses the notice, which the page of the plan still says: at most once, and never twice
    await this.notices.tell(notices)
    for (const subscription of ended) await this.cancelAtGateway(subscription)
    return outcome
  }

  /**
   * The job of the billing, every few minutes: the stored events that no handling took (the route's own handing on failed, or the API stopped),
   * then the smaller plans whose paid period ends within the lead, asked of the gateway with no charge.
   */
  async settle(): Promise<void> {
    const now = this.clock.now().getTime()
    for (const key of await this.store.unhandledEvents(new Date(now - UNHANDLED_AFTER_MS), MOST_PER_RUN)) {
      await this.handle(key).catch((error: unknown) => {
        this.warnings.warn(`The event ${key.id} of ${key.gateway} was not handled: ${describeError(error)}`)
      })
    }
    const due = await this.store.withNextDue(new Date(now), new Date(now + SMALLER_PLAN_LEAD_MS), MOST_PER_RUN)
    for (const found of due) {
      await this.exclusive(found, (held) => this.startNext(held))
    }
  }

  /**
   * Asks the gateway for the smaller plan that waits, with no charge, and makes it the subscription's price; a refusal is written and waits for the
   * next run. Nothing is asked once the paid period has ended: the renewal was charged at the bigger plan, which then holds for that period, and the
   * smaller one waits for the end of the next. A waiting price retired since gives way to the current price of the same plan and period.
   */
  private async startNext(held: StoredSubscription | null): Promise<void> {
    if (held?.state !== SUBSCRIPTION_STATE.Active || held.nextPriceId === null) return
    if (Number(held.periodEnd) <= this.clock.now().getTime()) return
    const next = await this.currentOf(held.nextPriceId)
    if (next === null) return
    try {
      await this.gateway.changePlan(held.gatewaySubscriptionId, pricedOf(next), CHANGE_CHARGE.None)
    } catch (error) {
      this.warnings.warn(`The smaller plan of the subscription ${held.id} was not started: ${describeError(error)}`)
      return
    }
    await this.saved(held, { priceId: next.id, planId: next.planId, period: next.period, nextPriceId: null })
  }

  /**
   * The price the gateway sells a waiting plan at now: the current price of its plan and period, which may have replaced the one the buyer was told
   * (the gateway sells only its current price). Nothing when it is dearer than what they were told, so that nobody is charged more than told: the
   * change then waits, with a warning for an admin. Nothing too when the plan has no price now.
   */
  private async currentOf(priceId: string): Promise<StoredPrice | null> {
    const told = await this.catalog.priceById(priceId)
    const current = told && (await this.catalog.currentPrice(told.planId, told.period))
    if (current === null || told === null) return null
    if (current.amountCents <= told.amountCents) return current
    this.warnings.warn(
      `The smaller plan ${told.planId} costs more now than its buyer was told: the change waits for an admin`
    )
    return null
  }

  /**
   * Runs one change of a subscription at a time in this process, over the subscription as the store has it when its turn comes (nothing when it
   * is gone), so that two requests, or a request and the job, never both ask the gateway on an old reading.
   */
  private async exclusive<T>(
    found: StoredSubscription,
    work: (held: StoredSubscription | null) => Promise<T>
  ): Promise<T> {
    const before = this.turns.get(found.id) ?? Promise.resolve()
    const turn = before.then(async () => {
      const held = await this.store.transaction((unit) => unit.current(found))
      return work(holdsPlan(held.state) ? held : null)
    })
    const settled = turn.then(
      () => undefined,
      () => undefined
    )
    this.turns.set(found.id, settled)
    try {
      return await turn
    } finally {
      if (this.turns.get(found.id) === settled) this.turns.delete(found.id)
    }
  }

  private async apply(
    unit: BillingUnit,
    event: GatewayEvent,
    ended: StoredSubscription[],
    notices: BillingNotice[]
  ): Promise<EventOutcome> {
    const told = event.subscription
    if (told === null || event.kind === GATEWAY_EVENT.Other) return EVENT_OUTCOME.Nothing
    await unit.lockSubscription(this.gateway.name, told.subscriptionId)
    const known = await unit.subscription(this.gateway.name, told.subscriptionId)
    const current = known ?? (await this.started(unit, event, told))
    if (current === null) {
      this.warnings.warn(
        `The subscription ${told.subscriptionId} of ${this.gateway.name} has no buyer the service knows, or its mode is not its checkout's`
      )
      return EVENT_OUTCOME.NoBuyer
    }
    if (known !== null && !eventApplies(known, event.occurredAt)) return EVENT_OUTCOME.Older
    let next = await this.after(current, event, told)
    const paid = known === null && holdsPlan(next.state)
    const refused = paid ? await this.refusalOfNew(unit, next) : null
    if (refused !== null) {
      // Paid, but it must not hold: it is ended here and cancelled at the gateway, and an admin gives the money back
      this.warnings.warn(`The new subscription ${told.subscriptionId} was ended (${refused}): refund its payment`)
      next = {
        ...next,
        state: SUBSCRIPTION_STATE.Ended,
        nextPriceId: null,
        endedAt: this.clock.now(),
        endReason: refused
      }
    }
    await unit.saveSubscription(next)
    // The payment is confirmed: the use of a promo code the checkout held counts now, whatever became of the subscription (the discount was taken)
    if (paid && told.checkoutId !== null)
      await unit.confirmPromoUse(told.checkoutId, next.id, event.mode, event.occurredAt)
    await this.followPlan(unit, next.userId)
    // The discount a renewal was taken under, read before its own payment is written, which would count against the discount
    const discount = known !== null && isRenewal(known, next, event) ? await unit.discountCodeOf(next.id) : null
    const payment = paymentOf(event, known, next, this.gateway.name, this.newId())
    if (payment !== null) await unit.savePayment(payment)
    // Nobody whose account is being deleted or erased is told of the end of a plan they asked to end
    if (known !== null && next.userId !== null && (await unit.accountOpen(next.userId))) {
      notices.push(...noticesOf(known, next, event, discount))
    }
    // A refund or a dispute ends the paid plan at once; the gateway is told so, so that no renewal follows
    if (!holdsPlan(next.state) && next.endReason !== END_REASON.Gateway && told.state !== SUBSCRIPTION_STATE.Ended) {
      ended.push(next)
    }
    return EVENT_OUTCOME.Applied
  }

  /**
   * Why a subscription just paid must not hold a plan: its account is erased or being deleted (the checkout was paid after the deletion was asked),
   * or the account holds another one (two checkouts paid); nothing when it may hold.
   */
  private async refusalOfNew(unit: BillingUnit, subscription: StoredSubscription): Promise<EndReason | null> {
    if (subscription.userId === null || !(await unit.accountOpen(subscription.userId))) return END_REASON.Deletion
    const others = (await unit.heldBy(subscription.userId)).filter(({ id }) => id !== subscription.id)
    return others.length > 0 ? END_REASON.Duplicate : null
  }

  /**
   * A subscription the service does not know yet: made from the checkout whose id the gateway handed back; nothing without one, or when the
   * checkout was made at another gateway or in another mode than the event's (a test payment never gives a live plan).
   */
  private async started(
    unit: BillingUnit,
    event: GatewayEvent,
    told: GatewaySubscription
  ): Promise<StoredSubscription | null> {
    const checkout = told.checkoutId === null ? null : await unit.checkout(told.checkoutId)
    if (checkout?.gateway !== this.gateway.name || checkout.mode !== event.mode) return null
    const shown = await this.catalog.priceById(checkout.priceId)
    if (shown === null) return null
    return {
      id: this.newId(),
      userId: checkout.userId,
      gateway: this.gateway.name,
      gatewaySubscriptionId: told.subscriptionId,
      gatewayCustomerId: told.customerId,
      mode: event.mode,
      priceId: shown.id,
      planId: shown.planId,
      period: shown.period,
      state: told.state,
      periodEnd: told.periodEnd,
      nextPriceId: null,
      // Older than any event, so that the first one is applied whatever its time
      lastEventAt: new Date(0),
      startedAt: event.occurredAt,
      endedAt: null,
      endReason: null
    }
  }

  /** The subscription after an event: its state, its period, and its plan when the gateway tells another one. */
  private async after(
    current: StoredSubscription,
    event: GatewayEvent,
    told: GatewaySubscription
  ): Promise<StoredSubscription> {
    const endsNow = event.kind === GATEWAY_EVENT.Refunded || event.kind === GATEWAY_EVENT.Disputed
    const state = endsNow ? SUBSCRIPTION_STATE.Ended : told.state
    const price = await this.priceTold(current, told.plan)
    const ended = !holdsPlan(state)
    return {
      ...current,
      gatewayCustomerId: told.customerId ?? current.gatewayCustomerId,
      state,
      periodEnd: told.periodEnd ?? current.periodEnd,
      ...(price !== null && {
        priceId: price.id,
        planId: price.planId,
        period: price.period,
        nextPriceId: price.id === current.nextPriceId ? null : current.nextPriceId
      }),
      ...(ended && { nextPriceId: null }),
      lastEventAt: event.occurredAt,
      endedAt: ended ? (current.endedAt ?? this.clock.now()) : null,
      endReason: ended
        ? (current.endReason ??
          (event.kind === GATEWAY_EVENT.Refunded
            ? END_REASON.Refund
            : event.kind === GATEWAY_EVENT.Disputed
              ? END_REASON.Dispute
              : END_REASON.Gateway))
        : null
    }
  }

  /**
   * The price of a plan the gateway tells, when it is not the one the subscription pays: the waiting smaller plan when it is that one, else the
   * current price of the plan. Nothing when the gateway tells the same plan, or none the service sells.
   */
  private async priceTold(current: StoredSubscription, plan: PlanAndPeriod | null): Promise<StoredPrice | null> {
    if (plan === null || (plan.planId === current.planId && plan.period === current.period)) return null
    const waiting = current.nextPriceId === null ? null : await this.catalog.priceById(current.nextPriceId)
    if (waiting !== null && waiting.planId === plan.planId && waiting.period === plan.period) return waiting
    return this.catalog.currentPrice(plan.planId, plan.period)
  }

  /**
   * The user's plan follows what they hold, by the one rule of `planToHold` (a subscription, a plan an admin gave, the trial): the biggest, else the
   * Free plan; nothing for a subscription whose account is erased.
   */
  private async followPlan(unit: BillingUnit, userId: string | null): Promise<void> {
    if (userId === null) return
    await unit.followPlan(userId, this.clock.now())
  }

  /**
   * Whether a plan an admin gave the user, for nothing, is as big as the plan asked for: to pay for it would be to pay for what is free. A test
   * pays nothing, so the test store asks no such question (17.15).
   */
  private async coveredByGift(userId: string, planId: string): Promise<boolean> {
    if (this.mode === PAYMENT_MODE.Test) return false
    const given = await this.store.givenPlanOf(userId, this.clock.now())
    return given !== null && coversPlan(given, planId)
  }

  private async bigger(from: Pick<StoredSubscription, 'planId' | 'period'>, to: PlanAndPeriod): Promise<boolean> {
    return isBigger(
      { monthCents: await this.monthCents(from.planId), period: from.period },
      { monthCents: await this.monthCents(to.planId), period: to.period }
    )
  }

  /** The price of a month of a plan: its monthly price, else a twelfth of its yearly one; nothing for a plan with neither. */
  private async monthCents(planId: string): Promise<number> {
    const month = await this.catalog.currentPrice(planId, PLAN_PERIOD.Month)
    const year = month === null ? await this.catalog.currentPrice(planId, PLAN_PERIOD.Year) : null
    return monthCentsOf({ month: month?.amountCents ?? null, year: year?.amountCents ?? null })
  }

  /** Ends a subscription in the service, and the user's plan follows. */
  private async end(held: StoredSubscription, reason: EndReason): Promise<void> {
    await this.store.transaction(async (unit) => {
      const current = await unit.current(held)
      // An event handled meanwhile that ended it keeps its own reason
      if (!holdsPlan(current.state)) return
      await unit.saveSubscription({
        ...current,
        state: SUBSCRIPTION_STATE.Ended,
        nextPriceId: null,
        endedAt: this.clock.now(),
        endReason: reason
      })
      await this.followPlan(unit, current.userId)
    })
  }

  /**
   * Writes a change the user asked for (or the job made) over the subscription as it is now, and the plan follows it. An event handled meanwhile
   * that ended it wins: nothing is written over the end.
   */
  private async saved(held: StoredSubscription, change: SubscriptionChange): Promise<void> {
    await this.store.transaction(async (unit) => {
      const current = await unit.current(held)
      if (!holdsPlan(current.state)) return
      // An event the gateway made before this change, and handled after it, does not undo it
      const lastEventAt = new Date(Math.max(current.lastEventAt.getTime(), this.clock.now().getTime()))
      await unit.saveSubscription({ ...current, ...change, lastEventAt })
      await this.followPlan(unit, current.userId)
    })
  }

  /** Writes a change the user asked for, and answers their subscription as it is then. */
  private async savedAnswer(
    userId: string,
    held: StoredSubscription,
    change: SubscriptionChange
  ): Promise<Result<MySubscription, BillingRefusal>> {
    await this.saved(held, change)
    return succeeded(await this.mine(userId))
  }

  /** Tells the gateway to end at once a subscription that a refund or a dispute ended; a refusal is only written, and 17.12 compares later. */
  private async cancelAtGateway(subscription: StoredSubscription): Promise<void> {
    await this.gateway.cancel(subscription.gatewaySubscriptionId, CANCEL_WHEN.Now).catch((error: unknown) => {
      this.warnings.warn(
        `The ended subscription ${subscription.id} was not cancelled at the gateway: ${describeError(error)}`
      )
    })
  }

  private refusedBy<T>(error: unknown): Result<T, BillingRefusal> {
    if (!(error instanceof GatewayRefused)) throw error
    this.warnings.warn(error.message)
    return failed(BILLING_REFUSAL.GatewayRefused)
  }

  private async answerOf(held: StoredSubscription): Promise<Subscription> {
    const next = held.nextPriceId === null ? null : await this.catalog.priceById(held.nextPriceId)
    const price = await this.catalog.priceById(held.priceId)
    // A price is retired and never deleted, so a subscription always finds the one it holds; an answer of 0 would say something false
    if (price === null) throw new Error(`The subscription ${held.id} holds a price that the catalog lacks`)
    return {
      planId: held.planId,
      period: held.period,
      state: held.state,
      mode: held.mode,
      price: { amountCents: price.amountCents, currency: price.currency },
      periodEnd: held.periodEnd?.toISOString() ?? null,
      next:
        next === null
          ? null
          : {
              planId: next.planId,
              period: next.period,
              price: { amountCents: next.amountCents, currency: next.currency }
            }
    }
  }
}
