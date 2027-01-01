import { BUYING, PLAN_PERIOD, type PlanPeriod } from '@quaerentor/contracts'
import { NOTIFICATION_KIND, type Notice } from '@quaerentor/kernel'
import {
  BillingNotices,
  noticesOf,
  PLAN_END_CAUSE
} from '../../src/billing/application/billing-notices.js'
import type { EventOutcome } from '../../src/billing/application/billing-store.js'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import { GATEWAY_EVENT } from '../../src/billing/application/payment-gateway.js'
import type { StoredPrice } from '../../src/billing/application/plan-catalog.js'
import { END_REASON, type StoredSubscription } from '../../src/billing/application/subscription-rules.js'
import { Subscriptions } from '../../src/billing/application/subscriptions.js'
import { type FakeDelivery, FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { MemoryBilling } from '../support/memory-billing.js'
import { MemoryCatalog } from '../support/memory-catalog.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com' }
const ADMIN = '00000000-0000-4000-8000-0000000000aa'
const START = new Date('2027-01-10T12:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000

/** A notifier that keeps what it is told, once for each key, as the real one does. */
class Told {
  readonly notices: { userId: string; notice: Notice }[] = []
  fails = false

  tell(userId: string, notice: Notice): Promise<void> {
    if (this.fails) return Promise.reject(new Error('the notifier is down'))
    const again = notice.key !== undefined && this.notices.some((each) => each.notice.key === notice.key)
    if (!again) this.notices.push({ userId, notice })
    return Promise.resolve()
  }

  kinds(): string[] {
    return this.notices.map(({ notice }) => notice.kind)
  }
}

function setup(): {
  subscriptions: Subscriptions
  store: MemoryBilling
  fake: FakePaymentGateway
  told: Told
  warnings: string[]
  deliver: (delivery: FakeDelivery) => Promise<EventOutcome | null>
  buy: (planId?: string, period?: PlanPeriod) => Promise<string>
} {
  const clock = { now: () => START }
  const store = new MemoryBilling()
  const catalog = new MemoryCatalog([
    { id: 'free', name: 'Free' },
    { id: 'plus', name: 'Plus', prices: [300, 1800] },
    { id: 'pro', name: 'Pro', prices: [700, 4200] }
  ])
  const prices = {
    currentPrice: (planId: string, period: PlanPeriod): Promise<StoredPrice | null> =>
      Promise.resolve(
        catalog.prices.find(
          (price) => price.planId === planId && price.period === period && !catalog.retired.has(price.id)
        ) ?? null
      ),
    priceById: (id: string) => catalog.priceById(id)
  }
  const fake = new FakePaymentGateway(clock, 'secret')
  for (const price of catalog.prices) fake.sell(price, price.amountCents)
  const buying = new BuyingSwitch(store, { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) }, clock)
  const told = new Told()
  const warnings: string[] = []
  let ids = 0
  const subscriptions = new Subscriptions(
    store,
    fake,
    prices,
    buying,
    { returnUrl: 'https://quaerentor.test/plans?checkout=done' },
    clock,
    () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    { warn: (message) => void warnings.push(message) },
    new BillingNotices(told, { warn: (message) => void warnings.push(message) })
  )
  const deliver = async (delivery: FakeDelivery): Promise<EventOutcome | null> =>
    subscriptions.handle(await subscriptions.receive(delivery.body, delivery.headers))
  const buy = async (planId = 'plus', period: PlanPeriod = PLAN_PERIOD.Month): Promise<string> => {
    await store.saveBuying(BUYING.Everyone, null, ADMIN, START)
    const checkout = await subscriptions.startCheckout(ANN, { planId, period })
    if (!checkout.ok) throw new Error(checkout.error)
    const checkoutId = fake.checkoutIds().at(-1) ?? ''
    await deliver(fake.pay(checkoutId))
    return fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? ''
  }
  return { subscriptions, store, fake, told, warnings, deliver, buy }
}

const held = (overrides: Partial<StoredSubscription> = {}): StoredSubscription => ({
  id: '00000000-0000-4000-8000-000000000001',
  userId: ANN.id,
  gateway: 'fake',
  gatewaySubscriptionId: 'sub_1',
  gatewayCustomerId: 'cus_1',
  mode: 'live',
  priceId: '00000000-0000-4000-8000-0000000000c1',
  planId: 'plus',
  period: PLAN_PERIOD.Month,
  state: 'active',
  periodEnd: new Date('2027-02-10T12:00:00Z'),
  nextPriceId: null,
  lastEventAt: START,
  startedAt: START,
  endedAt: null,
  endReason: null,
  ...overrides
})

describe('what a change of a subscription tells the user (task 17.8)', () => {
  it('tells a failed renewal once for the period it is about, and not again while it is tried again', () => {
    const before = held()
    const failed = held({ state: 'pastDue' })

    const [first] = noticesOf(before, failed)

    expect(first).toMatchObject({
      userId: ANN.id,
      notice: { kind: NOTIFICATION_KIND.PaymentFailed, params: { plan: 'plus', period: 'month' } }
    })
    expect(noticesOf(failed, held({ state: 'pastDue', lastEventAt: new Date(START.getTime() + DAY_MS) }))).toEqual([])
    // Another failure a period later has another key
    const next = noticesOf(held({ periodEnd: new Date('2027-03-10T12:00:00Z') }), failed)
    expect(next[0]?.notice.key).not.toBe(first?.notice.key)
  })

  it('tells a renewal: the same price paid for another period, also after a failed one', () => {
    const renewal = held({ periodEnd: new Date('2027-03-10T12:00:00Z') })

    expect(noticesOf(held(), renewal)).toMatchObject([
      { notice: { kind: NOTIFICATION_KIND.PlanRenewed, params: { periodEnd: '2027-03-10T12:00:00.000Z' } } }
    ])
    expect(noticesOf(held({ state: 'pastDue' }), renewal)).toMatchObject([
      { notice: { kind: NOTIFICATION_KIND.PlanRenewed } }
    ])
  })

  it.each([
    ['a change of plan', held({ priceId: '00000000-0000-4000-8000-0000000000c2', planId: 'pro' })],
    ['a period that moved by less than a period', held({ periodEnd: new Date('2027-02-20T12:00:00Z') })],
    ['a subscription that is ending', held({ state: 'ending', periodEnd: new Date('2027-03-10T12:00:00Z') })],
    ['a period the gateway did not tell', held({ periodEnd: null })]
  ])('tells no renewal for %s', (_name, after) => {
    expect(noticesOf(held(), after).filter(({ notice }) => notice.kind === NOTIFICATION_KIND.PlanRenewed)).toEqual([])
  })

  it('moves a year by a year, and a renewal of it is a renewal', () => {
    const before = held({ period: PLAN_PERIOD.Year, periodEnd: new Date('2027-06-01T00:00:00Z') })
    const after = held({ period: PLAN_PERIOD.Year, periodEnd: new Date('2028-06-01T00:00:00Z') })

    expect(noticesOf(before, after)).toHaveLength(1)
  })

  it.each([
    [
      'the tries of a failed renewal ran out',
      held({ state: 'pastDue' }),
      END_REASON.Gateway,
      PLAN_END_CAUSE.PaymentFailed
    ],
    ['the cancellation reached its end', held({ state: 'ending' }), END_REASON.Gateway, PLAN_END_CAUSE.Cancelled],
    ['a refund ended it', held(), END_REASON.Refund, PLAN_END_CAUSE.Refund],
    ['a dispute ended it', held(), END_REASON.Dispute, PLAN_END_CAUSE.Dispute],
    ['the gateway ended it with no reason', held(), END_REASON.Gateway, PLAN_END_CAUSE.Other]
  ])('tells the end of the paid plan when %s', (_name, before, endReason, cause) => {
    const after = held({ state: 'ended', endedAt: START, endReason })

    expect(noticesOf(before, after)).toEqual([
      {
        userId: ANN.id,
        notice: {
          kind: NOTIFICATION_KIND.PlanEnded,
          params: { plan: 'plus', cause },
          key: `billing-plan-ended-${before.id}`
        }
      }
    ])
  })

  it.each([END_REASON.Deletion, END_REASON.Duplicate])(
    'tells nothing of an end the user asked for or did not feel (%s)',
    (endReason) => {
      expect(noticesOf(held(), held({ state: 'ended', endedAt: START, endReason }))).toEqual([])
    }
  )

  it('tells nothing for an account that is erased, and nothing for a change that moves nothing they tell', () => {
    expect(noticesOf(held({ userId: null }), held({ userId: null, state: 'pastDue' }))).toEqual([])
    expect(noticesOf(held(), held({ state: 'ending' }))).toEqual([])
    expect(noticesOf(held(), held({ nextPriceId: '00000000-0000-4000-8000-0000000000c3' }))).toEqual([])
  })
})

describe('the notices of the events, once each (task 17.8)', () => {
  it('tells a failed renewal, then the renewal that mends it, and the first payment and a replayed webhook tell nothing more', async () => {
    const { fake, told, deliver, buy } = setup()
    const id = await buy()
    expect(told.notices).toEqual([])

    const failing = fake.happen(id, GATEWAY_EVENT.PaymentFailed)
    await deliver(failing)
    // The same delivery again, and the same event made again with the state it already has
    await deliver(failing)
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed])
    expect(told.notices[0]).toMatchObject({ userId: ANN.id, notice: { params: { plan: 'plus' } } })

    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed, NOTIFICATION_KIND.PlanRenewed])
  })

  it('tells a renewal of an active plan, and the end when the tries run out', async () => {
    const { fake, told, deliver, buy } = setup()
    const id = await buy()

    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))
    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))
    await deliver(fake.happen(id, GATEWAY_EVENT.Ended))

    expect(told.kinds()).toEqual([
      NOTIFICATION_KIND.PlanRenewed,
      NOTIFICATION_KIND.PaymentFailed,
      NOTIFICATION_KIND.PlanEnded
    ])
    expect(told.notices[2]?.notice.params).toEqual({ plan: 'plus', cause: PLAN_END_CAUSE.PaymentFailed })
  })

  it('tells the end of a cancellation once it reaches its end, and of a refund at once', async () => {
    const { fake, told, deliver, buy } = setup()
    const id = await buy()
    await deliver(fake.happen(id, GATEWAY_EVENT.Cancelled))
    expect(told.notices).toEqual([])

    await deliver(fake.happen(id, GATEWAY_EVENT.Ended))

    expect(told.notices.map(({ notice }) => notice.params)).toEqual([{ plan: 'plus', cause: PLAN_END_CAUSE.Cancelled }])
    const second = setup()
    const refunded = await second.buy('pro', PLAN_PERIOD.Year)
    await second.deliver(second.fake.happen(refunded, GATEWAY_EVENT.Refunded))
    expect(second.told.notices.map(({ notice }) => notice.params)).toEqual([
      { plan: 'pro', cause: PLAN_END_CAUSE.Refund }
    ])
  })

  it('tells a late webhook nothing, and a repair that comes after the webhook did nothing twice', async () => {
    const { fake, told, deliver, buy } = setup()
    const id = await buy()
    const early = new Date(START.getTime() - DAY_MS)
    const failing = fake.happen(id, GATEWAY_EVENT.PaymentFailed)
    await deliver(failing)
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed])

    // A delivery made before the failure, and handled after it, is older than what the service knows
    const late = await deliver(fake.happen(id, GATEWAY_EVENT.Paid, early))
    // The comparison reads the subscription as it is and brings it to the state it already has
    const repair = await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed, new Date(START.getTime() + 1000)))

    expect(late).toBe('older')
    expect(repair).toBe('applied')
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed])
  })

  it('does not fail the change when the notifier does: the payment is kept and the miss is written', async () => {
    const { fake, store, told, warnings, deliver, buy } = setup()
    const id = await buy()
    told.fails = true

    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))

    expect([...store.subscriptions.values()][0]?.state).toBe('pastDue')
    expect(warnings.some((message) => message.includes('account.payment_failed'))).toBe(true)
  })
})
