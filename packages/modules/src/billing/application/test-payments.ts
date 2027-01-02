import {
  type AdminTestPayments,
  type Checkout,
  type CustomerPage,
  EVENT_OUTCOMES,
  type LimitName,
  type Limits,
  type MyTrial,
  PAYMENT_MODE,
  PLAN_PERIOD,
  type Plans,
  PRICE_CURRENCY,
  type StartTestCheckout,
  TEST_DAILY_PRODUCTS,
  type TestEventKind,
  type TestOfferItem,
  type TestPaymentEvent,
  UNLIMITED
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import type { BillingStore, StoredEvent } from './billing-store.js'
import { MADE_HERE } from './payment-gateway.js'
import type { BillingRefusal, Buyer, Subscriptions } from './subscriptions.js'
import type { TrialRefusal, Trials } from './trials.js'

/** The token of `TestPayments` among the providers. */
export const TEST_PAYMENTS = Symbol('TestPayments')

/** The most events of the admin's test subscriptions that the page shows. */
const MOST_EVENTS = 50

/** What a value of an event's body that may name a person, or be a secret, is shown as. */
export const HIDDEN = '[hidden]'

/**
 * The parts of a key of an event's body whose value may name a person or be a secret, in any object, whatever the case: `first_name`,
 * `phone_number`, `billing_address`, `vat_id` and `custom_fields` (what a buyer typed on the checkout) are hidden whole.
 */
const HIDDEN_KEYS =
  /e-?mail|name|phone|address|line[12]|city|postal|zip|^ip$|ip_?addr|last_?four|last4|card|fingerprint|tax|vat|secret|token|signature|api_?key|custom_?field|birth/i

/** The kinds of object whose `name` names a thing the service sells, not a person. */
const NAMED_THINGS = new Set(['product', 'discount', 'feature'])

const EMAIL = /[^\s@"]+@[^\s@"]+\.[^\s@"]+/g

/**
 * An event's body with every value that may name a person or be a secret hidden (17.15): the emails wherever they are, the person's name, address,
 * phone and card, and any secret, token or signature. What the gateway says of the subscription, the product and the money stays, so that an agent
 * compares it with the gateway's documentation.
 */
export function hidePersonal(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(EMAIL, HIDDEN)
  if (Array.isArray(value)) return value.map(hidePersonal)
  if (typeof value !== 'object' || value === null) return value
  const object = value as Record<string, unknown>
  const named = typeof object['object'] === 'string' && NAMED_THINGS.has(object['object'])
  return Object.fromEntries(
    Object.entries(object).map(([key, inner]) => [
      key,
      HIDDEN_KEYS.test(key) && !(named && key === 'name') ? HIDDEN : hidePersonal(inner)
    ])
  )
}

/** The body of a stored event as the page shows it: parsed and hidden where personal; a body that is not JSON is not shown. */
function payloadOf(rawBody: string): unknown {
  try {
    return hidePersonal(JSON.parse(rawBody))
  } catch {
    return HIDDEN
  }
}

const outcomeOf = (outcome: string | null): TestPaymentEvent['outcome'] =>
  (EVENT_OUTCOMES as readonly string[]).includes(outcome ?? '') ? (outcome as TestPaymentEvent['outcome']) : null

const eventOf = (stored: StoredEvent): TestPaymentEvent => ({
  id: stored.id,
  gatewayKind: stored.gatewayKind,
  kind: stored.kind,
  occurredAt: stored.occurredAt.toISOString(),
  receivedAt: stored.receivedAt.toISOString(),
  outcome: outcomeOf(stored.outcome),
  madeHere: stored.id.startsWith(MADE_HERE),
  payload: payloadOf(stored.rawBody)
})

/** The limits of a plan that are lower than another's: what it would hold back. */
export function lowerLimits(now: Limits, other: Limits): LimitName[] {
  const size = (limit: number | typeof UNLIMITED): number => (limit === UNLIMITED ? Number.POSITIVE_INFINITY : limit)
  return (Object.keys(now) as LimitName[]).filter((name) => size(other[name]) < size(now[name]))
}

/** What the page reads of the plans of the admin: the plan they are on now and the one they hold without their tests, and the limits of a plan. */
export interface TestPlans {
  plansOf(userId: string): Promise<{ readonly plan: string; readonly planWithoutTests: string }>
  limitsOfPlan(planId: string): Promise<Limits>
  /** The plans the website shows, with their prices. */
  listPublic(): Promise<Plans>
}

/** Who holds a test, and who may test: the accounts with a test subscription or a test trial, and whether one holds `billing.test`. */
export interface Testers {
  holding(): Promise<readonly string[]>
  mayTest(userId: string): Promise<boolean>
}

/**
 * The page of test payments (task 17.15): an admin with `billing.test` buys, changes, cancels and ends plans in the gateway's test store, by the
 * same code as a user's (the test store's own `Subscriptions`), whatever the switch of buying says. A test plan holds for the admin's own account,
 * by the one rule of a user's plan, until they end it at one press; the events of their test subscriptions are shown, with nothing personal in
 * them, so that the gateway's real answers can be compared with its documentation.
 */
export class TestPayments {
  constructor(
    private readonly subscriptions: Subscriptions,
    private readonly store: Pick<BillingStore, 'eventsOf' | 'heldBy'>,
    private readonly trials: Pick<Trials, 'startTest' | 'endTest' | 'testEndsAt'>,
    private readonly plans: TestPlans,
    /** Whether a test store is set: with none, nothing can be bought on the page. */
    private readonly hasStore: boolean,
    private readonly testers: Testers
  ) {
    if (subscriptions.mode !== PAYMENT_MODE.Test)
      throw new Error('The page of test payments takes the test store alone')
  }

  /** The page for the signed-in admin. */
  async view(userId: string): Promise<AdminTestPayments> {
    const [{ plan, planWithoutTests: planAfterTest }, [held], { subscription }, trialEndsAt, stored] =
      await Promise.all([
        this.plans.plansOf(userId),
        this.store.heldBy(userId),
        this.subscriptions.mine(userId),
        this.trials.testEndsAt(userId),
        this.store.eventsOf(userId, MOST_EVENTS)
      ])
    const limitsNow = await this.plans.limitsOfPlan(plan)
    const lowerThanNow = async (planId: string): Promise<LimitName[]> =>
      lowerLimits(limitsNow, await this.plans.limitsOfPlan(planId))
    const events = stored.map(eventOf)
    // The daily product the subscription held pays for is told by its newest event: the events come newest first
    const testOffer =
      stored.find(({ event }) => event.subscription?.subscriptionId === held?.gatewaySubscriptionId)?.event.subscription
        ?.testOffer ?? null
    return {
      store: this.hasStore,
      plan,
      planAfterTest,
      lowerAfterTest: await lowerThanNow(planAfterTest),
      offers: await this.offers(lowerThanNow),
      subscription: subscription === null ? null : { ...subscription, testOffer },
      trialEndsAt: trialEndsAt?.toISOString() ?? null,
      events
    }
  }

  /** Each plan of the website for each period it has a price of, then the daily products of the test store for the plans it shows. */
  private async offers(lowerThanNow: (planId: string) => Promise<LimitName[]>): Promise<TestOfferItem[]> {
    const { plans } = await this.plans.listPublic()
    const offers: TestOfferItem[] = []
    for (const plan of plans) {
      for (const period of [PLAN_PERIOD.Month, PLAN_PERIOD.Year]) {
        const price = plan.prices[period]
        if (price === null) continue
        offers.push({
          planId: plan.id,
          period,
          offer: null,
          amountCents: price.amountCents,
          currency: PRICE_CURRENCY,
          trialDays: 0,
          lowerLimits: await lowerThanNow(plan.id)
        })
      }
    }
    for (const daily of TEST_DAILY_PRODUCTS) {
      if (!plans.some(({ id }) => id === daily.planId)) continue
      offers.push({
        planId: daily.planId,
        period: PLAN_PERIOD.Month,
        offer: daily.offer,
        amountCents: daily.amountCents,
        currency: PRICE_CURRENCY,
        trialDays: daily.trialDays,
        lowerLimits: await lowerThanNow(daily.planId)
      })
    }
    return offers
  }

  checkout(buyer: Buyer, asked: StartTestCheckout): Promise<Result<Checkout, BillingRefusal>> {
    return this.subscriptions.startCheckout(
      buyer,
      { planId: asked.planId, period: asked.period },
      asked.promoCode,
      asked.offer
    )
  }

  async change(
    userId: string,
    plan: Pick<StartTestCheckout, 'planId' | 'period'>
  ): Promise<Result<AdminTestPayments, BillingRefusal>> {
    const changed = await this.subscriptions.change(userId, plan)
    return changed.ok ? { ok: true, value: await this.view(userId) } : changed
  }

  async cancel(userId: string): Promise<Result<AdminTestPayments, BillingRefusal>> {
    const cancelled = await this.subscriptions.cancel(userId)
    return cancelled.ok ? { ok: true, value: await this.view(userId) } : cancelled
  }

  /** The address of the test store's customer page for the admin's test subscription (17.7's, for the test store). */
  customerPage(userId: string): Promise<Result<CustomerPage, BillingRefusal>> {
    return this.subscriptions.customerPage(userId)
  }

  /** Ends the admin's test subscription and test trial at once: the account is back on the plan it held without them. */
  async end(userId: string): Promise<AdminTestPayments> {
    await this.subscriptions.endTest(userId)
    await this.trials.endTest(userId)
    return this.view(userId)
  }

  async sendEvent(userId: string, kind: TestEventKind): Promise<Result<AdminTestPayments, BillingRefusal>> {
    const sent = await this.subscriptions.sendTestEvent(userId, kind)
    return sent.ok ? { ok: true, value: await this.view(userId) } : sent
  }

  /**
   * Ends the tests of every account that holds one and may test no more (17.15): an admin whose `billing.test` was taken away reaches the page no
   * more, so the job of the billing ends their test subscription and test trial, and the test store renews nothing for them. Answers how many.
   */
  async endWithoutPermission(): Promise<number> {
    let ended = 0
    for (const userId of await this.testers.holding()) {
      if (await this.testers.mayTest(userId)) continue
      await this.end(userId)
      ended++
    }
    return ended
  }

  /** The admin's try of the trial, whatever the switch says; it holds Pro while it runs and uses up nothing. */
  startTrial(userId: string): Promise<Result<MyTrial, TrialRefusal>> {
    return this.trials.startTest(userId)
  }
}
