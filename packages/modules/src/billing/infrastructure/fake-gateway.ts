import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import {
  LOWEST_PRICE_CENTS,
  PAYMENT_MODE,
  PLAN_PERIOD,
  type PaymentMode,
  SUBSCRIPTION_STATE,
  type SubscriptionState,
  TEST_DAILY_PRODUCTS,
  TEST_EVENT,
  type TestEventKind,
  testOfferSchema
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { z } from 'zod'
import {
  CANCEL_WHEN,
  type CancelWhen,
  type ChangeCharge,
  type CheckoutDiscount,
  type CheckoutToMake,
  EventRefused,
  GATEWAY_EVENT,
  GatewayRefused,
  type GatewayEvent,
  type GatewayEventKind,
  type GatewaySubscription,
  MADE_HERE,
  type MadeCheckout,
  type MadeCustomerPage,
  type MadePrice,
  type PaymentGateway,
  type PaymentLoss,
  type PlanAndPeriod,
  type PricedPlan,
  type PriceToMake,
  type SignedCall
} from '../application/payment-gateway.js'

/** The name of the fake gateway, which a subscription made through it records. */
export const FAKE_GATEWAY = 'fake'

/** The header of the fake's signature: an HMAC-SHA256 of the raw body with its secret, in hex, as a real gateway signs. */
export const FAKE_SIGNATURE_HEADER = 'fake-signature'

const DAY_MS = 24 * 60 * 60 * 1000
const PERIOD_DAYS = { [PLAN_PERIOD.Month]: 30, [PLAN_PERIOD.Year]: 365 } as const

/** A call of the fake to the service: the raw body and its headers, as the webhook's route takes them. */
export interface FakeDelivery {
  readonly body: Buffer
  readonly headers: Readonly<Record<string, string>>
  /** The id of the event, to send it again. */
  readonly eventId: string
}

/** What the fake tells of a subscription in an event, in its own shape (no real gateway's). */
const subscriptionSchema = z.strictObject({
  subscriptionId: z.string(),
  customerId: z.string().nullable(),
  plan: z.strictObject({ planId: z.string(), period: z.enum([PLAN_PERIOD.Month, PLAN_PERIOD.Year]) }).nullable(),
  state: z.enum([
    SUBSCRIPTION_STATE.Active,
    SUBSCRIPTION_STATE.PastDue,
    SUBSCRIPTION_STATE.Ending,
    SUBSCRIPTION_STATE.Ended
  ]),
  periodEnd: z.iso.datetime().nullable(),
  checkoutId: z.string().nullable(),
  mode: z.enum([PAYMENT_MODE.Test, PAYMENT_MODE.Live]),
  testOffer: testOfferSchema.nullable().default(null)
})

const eventSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(Object.values(GATEWAY_EVENT) as [GatewayEventKind, ...GatewayEventKind[]]),
  occurredAt: z.iso.datetime(),
  mode: z.enum([PAYMENT_MODE.Test, PAYMENT_MODE.Live]),
  subscription: subscriptionSchema.nullable(),
  payment: z
    .strictObject({ amountCents: z.number().int().nullable(), currency: z.string().nullable() })
    .nullable()
    .optional()
})

/** The state an event of a kind leaves a subscription in at the fake. */
const STATE_AFTER: Partial<Record<GatewayEventKind, SubscriptionState>> = {
  [GATEWAY_EVENT.Paid]: SUBSCRIPTION_STATE.Active,
  [GATEWAY_EVENT.PaymentFailed]: SUBSCRIPTION_STATE.PastDue,
  [GATEWAY_EVENT.Cancelled]: SUBSCRIPTION_STATE.Ending,
  [GATEWAY_EVENT.Ended]: SUBSCRIPTION_STATE.Ended
}

/** The kind of event that each event made for a test subscription is sent as. */
const KIND_OF_TEST_EVENT: Readonly<Record<TestEventKind, GatewayEventKind>> = {
  [TEST_EVENT.Renewal]: GATEWAY_EVENT.Paid,
  [TEST_EVENT.Failed]: GATEWAY_EVENT.PaymentFailed,
  [TEST_EVENT.TriesEnded]: GATEWAY_EVENT.Ended,
  [TEST_EVENT.Refund]: GATEWAY_EVENT.Refunded,
  [TEST_EVENT.Dispute]: GATEWAY_EVENT.Disputed
}

/** A subscription as the fake keeps it: with a plan and the end of its period, always. */
interface FakeSubscription extends GatewaySubscription {
  readonly plan: PlanAndPeriod
  readonly periodEnd: Date
}

interface FakeCheckout extends CheckoutToMake {
  readonly mode: PaymentMode
}

/**
 * A second adapter of the `PaymentGateway` port, a whole gateway in memory (task 17.3): it passes the same contract tests as Creem's adapter, and
 * serves the tests and a development environment with no gateway's key. It sells what its products say (by plan and period), signs its events as
 * a real gateway does, and lets a test pay a checkout, renew, fail and refund, each as a signed delivery to the service's route.
 */
export class FakePaymentGateway implements PaymentGateway {
  readonly lowestPaymentCents = LOWEST_PRICE_CENTS
  /** Set by a test; as Creem's adapter it refuses a change of a discounted subscription until that is proved. */
  changesWhileDiscounted = false
  readonly calls: string[] = []
  /** The discounts the checkouts asked for, by checkout. */
  readonly discounts = new Map<string, CheckoutDiscount>()
  private readonly prices = new Map<string, number>()
  private readonly checkouts = new Map<string, FakeCheckout>()
  private readonly subscriptions = new Map<string, FakeSubscription>()
  private refusal: string | null = null
  private readonly losses = new Map<string, PaymentLoss>()

  constructor(
    private readonly clock: Clock,
    private readonly secret: string,
    readonly mode: PaymentMode = PAYMENT_MODE.Test,
    private readonly pageUrl = 'https://pay.fake.test/checkout',
    /** A fake of the test store and one of the live store beside it are two gateways, each with its own name. */
    readonly name = FAKE_GATEWAY
  ) {}

  /** Puts a product in the fake's store: the plan of a period at a price in cents. */
  sell(plan: PlanAndPeriod, amountCents: number): this {
    this.prices.set(keyOf(plan), amountCents)
    return this
  }

  /** Makes every next call refused with a reason, as a gateway that is down or says no; nothing refuses again. */
  refuseWith(reason: string | null): void {
    this.refusal = reason
  }

  makePrice(price: PriceToMake): Promise<MadePrice> {
    return this.guarded('makePrice', () => {
      this.prices.set(keyOf(price), price.amountCents)
      return { gateway: this.name, gatewayPriceId: `price_${price.priceId}` }
    })
  }

  startCheckout(checkout: CheckoutToMake): Promise<MadeCheckout> {
    return this.guarded('startCheckout', () => {
      if (checkout.testOffer !== null) {
        const daily = TEST_DAILY_PRODUCTS.find(
          ({ offer, planId }) => offer === checkout.testOffer && planId === checkout.planId
        )
        if (this.mode !== PAYMENT_MODE.Test || daily === undefined) {
          throw new GatewayRefused(`no daily product of the test store sells ${checkout.planId}`)
        }
      } else if (this.prices.get(keyOf(checkout)) !== checkout.amountCents) {
        throw new GatewayRefused(`the price of ${keyOf(checkout)} is not the one the service shows`)
      }
      if (checkout.discount !== undefined) {
        if (checkout.amountCents - checkout.discount.offCents < this.lowestPaymentCents) {
          throw new GatewayRefused('the discount would take the payment below the lowest price')
        }
        this.discounts.set(checkout.checkoutId, checkout.discount)
      }
      this.checkouts.set(checkout.checkoutId, { ...checkout, mode: this.mode })
      return { url: `${this.pageUrl}/${checkout.checkoutId}`, mode: this.mode }
    })
  }

  changePlan(subscriptionId: string, plan: PricedPlan, charge: ChangeCharge): Promise<GatewaySubscription> {
    return this.guarded(`changePlan ${plan.planId} ${plan.period} ${charge}`, () => {
      if (this.prices.get(keyOf(plan)) !== plan.amountCents) {
        throw new GatewayRefused(`the price of ${keyOf(plan)} is not the one the service shows`)
      }
      return this.put({ ...this.known(subscriptionId), plan: { planId: plan.planId, period: plan.period } })
    })
  }

  cancel(subscriptionId: string, when: CancelWhen): Promise<GatewaySubscription> {
    return this.guarded(`cancel ${when}`, () => {
      const subscription = this.known(subscriptionId)
      if (subscription.state === SUBSCRIPTION_STATE.Ended) return subscription
      return this.put({
        ...subscription,
        state: when === CANCEL_WHEN.Now ? SUBSCRIPTION_STATE.Ended : SUBSCRIPTION_STATE.Ending
      })
    })
  }

  readSubscription(subscriptionId: string): Promise<GatewaySubscription | null> {
    return this.guarded('readSubscription', () => this.subscriptions.get(subscriptionId) ?? null)
  }

  subscriptionIds(): Promise<readonly string[]> {
    return this.guarded('subscriptionIds', () => [...this.subscriptions.keys()])
  }

  paymentLosses(): Promise<ReadonlyMap<string, PaymentLoss>> {
    return this.guarded('paymentLosses', () => new Map(this.losses))
  }

  customerPage(customerId: string, subscriptionId: string): Promise<MadeCustomerPage> {
    return this.guarded('customerPage', () => {
      const subscription = this.known(subscriptionId)
      if (subscription.customerId !== customerId)
        throw new GatewayRefused(`the subscription ${subscriptionId} is not of ${customerId}`)
      return { url: `${this.pageUrl}/customer/${customerId}` }
    })
  }

  readEvent(rawBody: Buffer, headers: Readonly<Record<string, string | undefined>>): GatewayEvent {
    const signature = headers[FAKE_SIGNATURE_HEADER] ?? ''
    const given = /^[0-9a-f]{64}$/i.test(signature) ? Buffer.from(signature, 'hex') : Buffer.alloc(0)
    const expected = createHmac('sha256', this.secret).update(rawBody).digest()
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new EventRefused('the signature does not hold')
    }
    const parsed = eventSchema.safeParse(safeJson(rawBody))
    if (!parsed.success) throw new EventRefused('the body is not an event')
    const { subscription, occurredAt, ...event } = parsed.data
    if (event.mode !== this.mode || (subscription !== null && subscription.mode !== this.mode)) {
      throw new EventRefused(`an event of the other mode reached the ${this.mode} route`)
    }
    return {
      ...event,
      payment: event.payment ?? null,
      gatewayKind: event.kind,
      occurredAt: new Date(occurredAt),
      subscription: subscription && {
        ...subscription,
        periodEnd: subscription.periodEnd === null ? null : new Date(subscription.periodEnd)
      }
    }
  }

  /** The buyer pays a checkout: the fake makes its subscription, active for a period, and answers the signed delivery of the payment. */
  pay(checkoutId: string): FakeDelivery {
    const checkout = this.checkouts.get(checkoutId)
    if (checkout === undefined) throw new Error(`No checkout ${checkoutId}`)
    const subscription = this.put({
      subscriptionId: `sub_${randomUUID()}`,
      customerId: `cus_${checkout.checkoutId}`,
      plan: { planId: checkout.planId, period: checkout.period },
      state: SUBSCRIPTION_STATE.Active,
      periodEnd: new Date(
        this.clock.now().getTime() + (checkout.testOffer === null ? PERIOD_DAYS[checkout.period] : 1) * DAY_MS
      ),
      checkoutId,
      mode: checkout.mode,
      testOffer: checkout.testOffer
    })
    return this.deliver(GATEWAY_EVENT.Paid, subscription, undefined, `evt_${randomUUID()}`)
  }

  /**
   * What happens next to a subscription, as a signed delivery: `paid` renews it for a period from the end of the last one, and the other kinds
   * leave it in their state. `at` backdates the event, for the tests of the order.
   */
  happen(subscriptionId: string, kind: GatewayEventKind, at?: Date, eventId = `evt_${randomUUID()}`): FakeDelivery {
    const subscription = this.known(subscriptionId)
    const days = subscription.testOffer === null ? PERIOD_DAYS[subscription.plan.period] : 1
    // A payment given back or taken back is what the gateway holds from now on, whether or not its webhook is delivered
    if (kind === GATEWAY_EVENT.Refunded || kind === GATEWAY_EVENT.Disputed) {
      if (this.losses.get(subscriptionId) !== GATEWAY_EVENT.Disputed) this.losses.set(subscriptionId, kind)
    }
    const renewed =
      kind === GATEWAY_EVENT.Paid ? new Date(subscription.periodEnd.getTime() + days * DAY_MS) : subscription.periodEnd
    return this.deliver(
      kind,
      this.put({ ...subscription, state: STATE_AFTER[kind] ?? subscription.state, periodEnd: renewed }),
      at,
      eventId
    )
  }

  testEvent(subscriptionId: string, kind: TestEventKind, at: Date): Promise<SignedCall> {
    return this.guarded(`testEvent ${kind}`, () => {
      if (this.mode !== PAYMENT_MODE.Test) throw new GatewayRefused('events are made for the test store only')
      const { body, headers } = this.happen(subscriptionId, KIND_OF_TEST_EVENT[kind], at, `${MADE_HERE}${randomUUID()}`)
      return { body, headers }
    })
  }

  /** The id of the subscription a checkout made, once it is paid. */
  subscriptionOfCheckout(checkoutId: string): GatewaySubscription | undefined {
    return [...this.subscriptions.values()].find((subscription) => subscription.checkoutId === checkoutId)
  }

  /** The checkouts made, newest last. */
  checkoutIds(): string[] {
    return [...this.checkouts.keys()]
  }

  private deliver(
    kind: GatewayEventKind,
    subscription: FakeSubscription,
    at: Date | undefined,
    eventId: string
  ): FakeDelivery {
    const body = Buffer.from(
      JSON.stringify({
        id: eventId,
        kind,
        occurredAt: (at ?? this.clock.now()).toISOString(),
        mode: subscription.mode,
        subscription: { ...subscription, periodEnd: subscription.periodEnd.toISOString() },
        payment: this.paymentOf(kind, subscription)
      })
    )
    return { body, headers: { [FAKE_SIGNATURE_HEADER]: this.sign(body) }, eventId }
  }

  /** What the fake says of the payment of an event: what it charged for a payment taken, a refund and a dispute, and nothing for a failed renewal. */
  private paymentOf(
    kind: GatewayEventKind,
    subscription: FakeSubscription
  ): { amountCents: number | null; currency: string | null } | null {
    if (kind === GATEWAY_EVENT.PaymentFailed) return { amountCents: null, currency: null }
    const charged = kind === GATEWAY_EVENT.Paid || kind === GATEWAY_EVENT.Refunded || kind === GATEWAY_EVENT.Disputed
    return charged ? { amountCents: this.prices.get(keyOf(subscription.plan)) ?? null, currency: 'USD' } : null
  }

  /** The signature of a body with the fake's secret, for a test that sends a body of its own. */
  sign(body: Buffer): string {
    return createHmac('sha256', this.secret).update(body).digest('hex')
  }

  private known(subscriptionId: string): FakeSubscription {
    const subscription = this.subscriptions.get(subscriptionId)
    if (subscription === undefined) throw new GatewayRefused(`no subscription ${subscriptionId}`)
    return subscription
  }

  private put(subscription: FakeSubscription): FakeSubscription {
    this.subscriptions.set(subscription.subscriptionId, subscription)
    return subscription
  }

  /** A call of the fake: written down, refused when the fake is set to refuse, and answered a turn later, as a gateway's would be. */
  private async guarded<T>(call: string, work: () => T): Promise<T> {
    this.calls.push(call)
    await Promise.resolve()
    if (this.refusal !== null) throw new GatewayRefused(this.refusal)
    return work()
  }
}

const keyOf = ({ planId, period }: PlanAndPeriod): string => `${planId}/${period}`

function safeJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString('utf8'))
  } catch {
    return null
  }
}
