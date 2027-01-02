import { PAYMENT_MODE, PLAN_PERIOD, SUBSCRIPTION_STATE, TEST_EVENT, TEST_OFFER } from '@quaerentor/contracts'
import {
  CANCEL_WHEN,
  CHANGE_CHARGE,
  EventRefused,
  GATEWAY_EVENT,
  type GatewayEventKind,
  GatewayRefused,
  MADE_HERE,
  type PaymentGateway
} from '../../src/billing/application/payment-gateway.js'
import { CreemGateway } from '../../src/billing/infrastructure/creem-gateway.js'
import { FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { CREEM_EVENT_OF, CreemStub } from '../support/creem-stub.js'

// The contract of the `PaymentGateway` port (task 17.3): each adapter passes the same tests, the fake one in memory and Creem's against a stand-in
// of its API whose shapes are those of its documentation (marked so in the stub, until the test payments of 17.1 record real ones).

const NOW = new Date('2027-01-10T12:00:00Z')
const SECRET = 'whsec_contract'

/** A signed call of the gateway to the service. */
interface Delivery {
  readonly body: Buffer
  readonly headers: Readonly<Record<string, string>>
}

/** What the contract asks of each adapter's test: the gateway, and a way to make its store pay, renew, fail and refund. */
interface Harness {
  readonly gateway: PaymentGateway
  /** The buyer pays the checkout that the service asked for with this id. */
  pay(checkoutId: string): Delivery
  /** The subscription the checkout made, by the gateway's id. */
  subscriptionOf(checkoutId: string): string
  /** What happens next to a subscription, as a signed delivery; `at` backdates it. */
  happen(subscriptionId: string, kind: Exclude<GatewayEventKind, 'other'>, at?: Date): Delivery
  /** The name of the header of the signature. */
  readonly signatureHeader: string
  /** A gateway that refuses the next call. */
  refuseNext(): void
  /** The same gateway's live store, with the same secret (17.15). */
  readonly live: PaymentGateway
  /** A paid checkout of the live store, signed with the same secret as the test store's: no route but the live one takes it. */
  livePayment(): Promise<Delivery>
}

const CHECKOUT = {
  checkoutId: '7b1f3c52-9c1e-4d7e-8a51-0c3f1b2a9d10',
  planId: 'plus',
  period: PLAN_PERIOD.Month,
  amountCents: 300,
  currency: 'USD',
  email: 'ann@example.com',
  returnUrl: 'https://quaerentor.test/plans?checkout=done',
  testOffer: null
}

function fakeHarness(): Harness {
  const live = new FakePaymentGateway({ now: () => NOW }, SECRET, PAYMENT_MODE.Live).sell(
    { planId: 'plus', period: PLAN_PERIOD.Month },
    300
  )
  const gateway = new FakePaymentGateway({ now: () => NOW }, SECRET)
    .sell({ planId: 'plus', period: PLAN_PERIOD.Month }, 300)
    .sell({ planId: 'plus', period: PLAN_PERIOD.Year }, 1800)
    .sell({ planId: 'pro', period: PLAN_PERIOD.Month }, 700)
    .sell({ planId: 'pro', period: PLAN_PERIOD.Year }, 4200)
  let refuse = false
  return {
    gateway: new Proxy(gateway, {
      get(target, name, receiver): unknown {
        const value = Reflect.get(target, name, receiver) as unknown
        if (typeof value !== 'function') return value
        return (...args: unknown[]): unknown => {
          if (refuse && name !== 'readEvent') {
            refuse = false
            return Promise.reject(new GatewayRefused('down'))
          }
          return (value as (...given: unknown[]) => unknown).apply(target, args)
        }
      }
    }),
    pay: (checkoutId) => gateway.pay(checkoutId),
    subscriptionOf: (checkoutId) => gateway.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? '',
    happen: (subscriptionId, kind, at) => gateway.happen(subscriptionId, kind, at),
    signatureHeader: 'fake-signature',
    refuseNext: () => {
      refuse = true
    },
    live,
    livePayment: async () => {
      await live.startCheckout(CHECKOUT)
      return live.pay(CHECKOUT.checkoutId)
    }
  }
}

function creemHarness(): Harness {
  const stub = new CreemStub(SECRET, () => NOW)
  const liveStub = new CreemStub(SECRET, () => NOW, 'live')
  const live = new CreemGateway(
    { environment: PAYMENT_MODE.Live, apiKey: 'creem_contract', webhookSecret: SECRET, apiUrl: 'https://creem.stub' },
    liveStub.send
  )
  return {
    gateway: new CreemGateway(
      {
        environment: PAYMENT_MODE.Test,
        apiKey: 'creem_test_contract',
        webhookSecret: SECRET,
        apiUrl: 'https://creem.stub'
      },
      stub.send
    ),
    pay: (checkoutId) => stub.pay(checkoutId),
    subscriptionOf: (checkoutId) => stub.subscriptionOf(checkoutId)?.id ?? '',
    happen: (subscriptionId, kind, at) => stub.happen(subscriptionId, CREEM_EVENT_OF[kind], at),
    signatureHeader: 'creem-signature',
    refuseNext: () => {
      stub.failNext = { status: 503, message: 'down' }
    },
    live,
    livePayment: async () => {
      await live.startCheckout(CHECKOUT)
      return liveStub.pay(CHECKOUT.checkoutId)
    }
  }
}

describe.each([
  ['the fake gateway', fakeHarness],
  ["Creem's adapter", creemHarness]
])('the contract of the payment gateway: %s (task 17.3)', (_name, harnessOf) => {
  let harness: Harness
  beforeEach(() => {
    harness = harnessOf()
  })

  async function paid(): Promise<string> {
    await harness.gateway.startCheckout(CHECKOUT)
    const { body, headers } = harness.pay(CHECKOUT.checkoutId)
    harness.gateway.readEvent(body, headers)
    return harness.subscriptionOf(CHECKOUT.checkoutId)
  }

  it('makes a checkout of a plan at the price the service shows, in test mode, with an address to send the buyer to', async () => {
    const made = await harness.gateway.startCheckout(CHECKOUT)

    expect(made.mode).toBe(PAYMENT_MODE.Test)
    expect(new URL(made.url).protocol).toBe('https:')
  })

  it('refuses a checkout whose price is not the gateway’s, so that nobody is charged more than told', async () => {
    await expect(harness.gateway.startCheckout({ ...CHECKOUT, amountCents: 299 })).rejects.toBeInstanceOf(
      GatewayRefused
    )
    await expect(harness.gateway.startCheckout({ ...CHECKOUT, planId: 'gold' })).rejects.toBeInstanceOf(GatewayRefused)
  })

  it('tells a refusal of the gateway as GatewayRefused', async () => {
    harness.refuseNext()

    await expect(harness.gateway.startCheckout(CHECKOUT)).rejects.toBeInstanceOf(GatewayRefused)
  })

  it('reads a paid checkout as the payment of its subscription, with the plan, the checkout, the mode and the end of the period', async () => {
    await harness.gateway.startCheckout(CHECKOUT)
    const { body, headers } = harness.pay(CHECKOUT.checkoutId)

    const event = harness.gateway.readEvent(body, headers)

    expect(event).toMatchObject({ kind: GATEWAY_EVENT.Paid, mode: PAYMENT_MODE.Test, occurredAt: NOW })
    expect(event.subscription).toMatchObject({
      plan: { planId: 'plus', period: PLAN_PERIOD.Month },
      state: SUBSCRIPTION_STATE.Active,
      checkoutId: CHECKOUT.checkoutId,
      mode: PAYMENT_MODE.Test
    })
    expect(event.subscription?.periodEnd?.getTime()).toBeGreaterThan(NOW.getTime())
    expect(event.id).not.toBe('')
  })

  it('refuses an event whose signature does not hold: none, a wrong one, or a body changed after signing', async () => {
    await harness.gateway.startCheckout(CHECKOUT)
    const { body, headers } = harness.pay(CHECKOUT.checkoutId)
    const header = harness.signatureHeader

    expect(() => harness.gateway.readEvent(body, {})).toThrow(EventRefused)
    expect(() => harness.gateway.readEvent(body, { [header]: 'a'.repeat(64) })).toThrow(EventRefused)
    expect(() => harness.gateway.readEvent(body, { [header]: 'not hex' })).toThrow(EventRefused)
    const changed = Buffer.from(body.toString('utf8').replace('plus', 'pro'))
    expect(() => harness.gateway.readEvent(changed, headers)).toThrow(EventRefused)
  })

  it.each([
    [GATEWAY_EVENT.Paid, SUBSCRIPTION_STATE.Active],
    [GATEWAY_EVENT.PaymentFailed, SUBSCRIPTION_STATE.PastDue],
    [GATEWAY_EVENT.Cancelled, SUBSCRIPTION_STATE.Ending],
    [GATEWAY_EVENT.Ended, SUBSCRIPTION_STATE.Ended]
  ] as const)('reads %s of a subscription with the state it leaves it in', async (kind, state) => {
    const subscriptionId = await paid()

    const { body, headers } = harness.happen(subscriptionId, kind)
    const event = harness.gateway.readEvent(body, headers)

    expect(event.kind).toBe(kind)
    expect(event.subscription).toMatchObject({
      subscriptionId,
      state,
      plan: { planId: 'plus', period: PLAN_PERIOD.Month }
    })
  })

  it.each([GATEWAY_EVENT.Refunded, GATEWAY_EVENT.Disputed])(
    'reads %s with the subscription it concerns',
    async (kind) => {
      const subscriptionId = await paid()
      const { body, headers } = harness.happen(subscriptionId, kind)

      const event = harness.gateway.readEvent(body, headers)

      expect(event.kind).toBe(kind)
      expect(event.subscription).toMatchObject({
        subscriptionId,
        checkoutId: CHECKOUT.checkoutId,
        mode: PAYMENT_MODE.Test
      })
    }
  )

  it('keeps the time the gateway made an event at, so that an older one is told apart', async () => {
    const subscriptionId = await paid()
    const earlier = new Date(NOW.getTime() - 60_000)

    const { body, headers } = harness.happen(subscriptionId, GATEWAY_EVENT.PaymentFailed, earlier)

    expect(harness.gateway.readEvent(body, headers).occurredAt).toEqual(earlier)
  })

  it('changes the plan of a subscription at once, with the difference or nothing charged', async () => {
    const subscriptionId = await paid()

    const bigger = await harness.gateway.changePlan(
      subscriptionId,
      { planId: 'pro', period: PLAN_PERIOD.Month, amountCents: 700, currency: 'USD' },
      CHANGE_CHARGE.Difference
    )
    const smaller = await harness.gateway.changePlan(
      subscriptionId,
      { planId: 'plus', period: PLAN_PERIOD.Month, amountCents: 300, currency: 'USD' },
      CHANGE_CHARGE.None
    )

    expect(bigger.plan).toEqual({ planId: 'pro', period: PLAN_PERIOD.Month })
    expect(smaller.plan).toEqual({ planId: 'plus', period: PLAN_PERIOD.Month })
    await expect(
      harness.gateway.changePlan(
        subscriptionId,
        { planId: 'gold', period: PLAN_PERIOD.Month, amountCents: 300, currency: 'USD' },
        CHANGE_CHARGE.None
      )
    ).rejects.toBeInstanceOf(GatewayRefused)
    // A price other than the gateway's is refused, so a change is never charged at a price the buyer was not shown
    await expect(
      harness.gateway.changePlan(
        subscriptionId,
        { planId: 'pro', period: PLAN_PERIOD.Year, amountCents: 4100, currency: 'USD' },
        CHANGE_CHARGE.Difference
      )
    ).rejects.toBeInstanceOf(GatewayRefused)
  })

  it('cancels at the end of the period or at once, and a second cancellation changes nothing', async () => {
    const subscriptionId = await paid()

    expect((await harness.gateway.cancel(subscriptionId, CANCEL_WHEN.PeriodEnd)).state).toBe(SUBSCRIPTION_STATE.Ending)
    expect((await harness.gateway.cancel(subscriptionId, CANCEL_WHEN.Now)).state).toBe(SUBSCRIPTION_STATE.Ended)
    expect((await harness.gateway.cancel(subscriptionId, CANCEL_WHEN.Now)).state).toBe(SUBSCRIPTION_STATE.Ended)
  })

  it('says which store it speaks to, and lists the subscriptions of that store whole, or refuses', async () => {
    const subscriptionId = await paid()

    expect(harness.gateway.mode).toBe(PAYMENT_MODE.Test)
    expect(await harness.gateway.subscriptionIds()).toEqual([subscriptionId])
    harness.refuseNext()
    await expect(harness.gateway.subscriptionIds()).rejects.toBeInstanceOf(GatewayRefused)
  })

  it('tells the subscriptions whose payment was refunded or disputed, whether or not the webhook was delivered, and refuses a list it cannot read', async () => {
    const refunded = await paid()
    expect(await harness.gateway.paymentLosses()).toEqual(new Map())

    harness.happen(refunded, GATEWAY_EVENT.Refunded)
    expect(await harness.gateway.paymentLosses()).toEqual(new Map([[refunded, GATEWAY_EVENT.Refunded]]))
    harness.happen(refunded, GATEWAY_EVENT.Disputed)
    expect(await harness.gateway.paymentLosses()).toEqual(new Map([[refunded, GATEWAY_EVENT.Disputed]]))
    harness.refuseNext()
    await expect(harness.gateway.paymentLosses()).rejects.toBeInstanceOf(GatewayRefused)
  })

  it('reads a subscription it knows, and nothing for one it does not', async () => {
    const subscriptionId = await paid()

    expect(await harness.gateway.readSubscription(subscriptionId)).toMatchObject({
      subscriptionId,
      state: SUBSCRIPTION_STATE.Active
    })
    expect(await harness.gateway.readSubscription('sub_nobody')).toBeNull()
  })

  it.each([
    [TEST_EVENT.Renewal, GATEWAY_EVENT.Paid, SUBSCRIPTION_STATE.Active],
    [TEST_EVENT.Failed, GATEWAY_EVENT.PaymentFailed, SUBSCRIPTION_STATE.PastDue],
    [TEST_EVENT.TriesEnded, GATEWAY_EVENT.Ended, SUBSCRIPTION_STATE.Ended],
    [TEST_EVENT.Refund, GATEWAY_EVENT.Refunded, null],
    [TEST_EVENT.Dispute, GATEWAY_EVENT.Disputed, null]
  ] as const)(
    'makes %s of a test subscription in its own shape, signed as it signs and marked as made here (17.15)',
    async (testKind, kind, state) => {
      const subscriptionId = await paid()

      const { body, headers } = await harness.gateway.testEvent(subscriptionId, testKind, NOW)
      const event = harness.gateway.readEvent(body, headers)

      expect(event.id.startsWith(MADE_HERE)).toBe(true)
      expect(event).toMatchObject({ kind, mode: PAYMENT_MODE.Test, occurredAt: NOW })
      expect(event.subscription).toMatchObject({
        subscriptionId,
        mode: PAYMENT_MODE.Test,
        ...(state !== null && { state })
      })
    }
  )

  it('renews a test subscription from the end of its period, and makes no event for one it does not know or in live (17.15)', async () => {
    const subscriptionId = await paid()
    const before = await harness.gateway.readSubscription(subscriptionId)

    const { body, headers } = await harness.gateway.testEvent(subscriptionId, TEST_EVENT.Renewal, NOW)

    const end = harness.gateway.readEvent(body, headers).subscription?.periodEnd?.getTime() ?? 0
    expect(end).toBeGreaterThan(before?.periodEnd?.getTime() ?? Number.POSITIVE_INFINITY)
    await expect(harness.gateway.testEvent('sub_nobody', TEST_EVENT.Renewal, NOW)).rejects.toBeInstanceOf(
      GatewayRefused
    )
    await expect(harness.live.testEvent(subscriptionId, TEST_EVENT.Renewal, NOW)).rejects.toBeInstanceOf(GatewayRefused)
  })

  it('refuses an event of the live store at the test store, and one of the test store at the live one, though the secret is the same (17.15)', async () => {
    await harness.gateway.startCheckout(CHECKOUT)
    const test = harness.pay(CHECKOUT.checkoutId)
    const live = await harness.livePayment()

    expect(() => harness.gateway.readEvent(live.body, live.headers)).toThrow(EventRefused)
    expect(() => harness.live.readEvent(test.body, test.headers)).toThrow(EventRefused)
    expect(harness.live.readEvent(live.body, live.headers).mode).toBe(PAYMENT_MODE.Live)
  })

  it('sells a daily product of the test store as the month of its plan, keeps it daily through a change, and never in live (17.15)', async () => {
    await harness.gateway.startCheckout({ ...CHECKOUT, testOffer: TEST_OFFER.Daily })
    const { body, headers } = harness.pay(CHECKOUT.checkoutId)
    const event = harness.gateway.readEvent(body, headers)
    const subscriptionId = event.subscription?.subscriptionId ?? ''

    expect(event.subscription).toMatchObject({
      plan: { planId: 'plus', period: PLAN_PERIOD.Month },
      testOffer: TEST_OFFER.Daily
    })
    expect(event.subscription?.periodEnd?.getTime()).toBeLessThanOrEqual(NOW.getTime() + 24 * 60 * 60 * 1000)
    const bigger = await harness.gateway.changePlan(
      subscriptionId,
      { planId: 'pro', period: PLAN_PERIOD.Month, amountCents: 700, currency: 'USD' },
      CHANGE_CHARGE.Difference
    )
    expect(bigger).toMatchObject({ plan: { planId: 'pro', period: PLAN_PERIOD.Month }, testOffer: TEST_OFFER.Daily })
    await expect(
      harness.gateway.startCheckout({ ...CHECKOUT, planId: 'plus', testOffer: TEST_OFFER.DailyAfterTrial })
    ).rejects.toBeInstanceOf(GatewayRefused)
    await expect(harness.live.startCheckout({ ...CHECKOUT, testOffer: TEST_OFFER.Daily })).rejects.toBeInstanceOf(
      GatewayRefused
    )
  })

  it("makes the address of the customer's own page for a subscription, and refuses another customer's or an unknown one (task 17.7)", async () => {
    const subscriptionId = await paid()
    const customerId = (await harness.gateway.readSubscription(subscriptionId))?.customerId ?? ''

    const page = await harness.gateway.customerPage(customerId, subscriptionId)

    expect(new URL(page.url).protocol).toBe('https:')
    await expect(harness.gateway.customerPage('cus_nobody', subscriptionId)).rejects.toBeInstanceOf(GatewayRefused)
    await expect(harness.gateway.customerPage(customerId, 'sub_nobody')).rejects.toBeInstanceOf(GatewayRefused)
  })

  it("tells a refusal of the gateway to open the customer's page as GatewayRefused (task 17.7)", async () => {
    const subscriptionId = await paid()
    const customerId = (await harness.gateway.readSubscription(subscriptionId))?.customerId ?? ''
    harness.refuseNext()

    await expect(harness.gateway.customerPage(customerId, subscriptionId)).rejects.toBeInstanceOf(GatewayRefused)
  })
})
