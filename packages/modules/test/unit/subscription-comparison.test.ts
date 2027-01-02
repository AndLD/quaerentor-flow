import { BUYING, PAYMENT_MODE, PLAN_PERIOD, type PlanPeriod, SUBSCRIPTION_STATE } from '@quaerentor/contracts'
import { type Notice, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import { CANCEL_WHEN, GATEWAY_EVENT, GatewayRefused } from '../../src/billing/application/payment-gateway.js'
import type { StoredPrice } from '../../src/billing/application/plan-catalog.js'
import { SubscriptionComparison } from '../../src/billing/application/subscription-comparison.js'
import { Subscriptions } from '../../src/billing/application/subscriptions.js'
import { END_REASON } from '../../src/billing/application/subscription-rules.js'
import { FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { NoPaymentGateway } from '../../src/billing/infrastructure/no-payment-gateway.js'
import { MemoryBilling } from '../support/memory-billing.js'
import { MemoryCatalog } from '../support/memory-catalog.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com' }
const ADMIN = '00000000-0000-4000-8000-0000000000aa'
const START = new Date('2027-01-10T12:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000

/** The comparison over a store in memory and the fake gateway, with the webhook's own handlers beside it. */
interface Setup {
  readonly comparison: SubscriptionComparison
  readonly store: MemoryBilling
  readonly fake: FakePaymentGateway
  readonly warnings: string[]
  readonly told: Notice[]
  readonly buy: (planId?: string, period?: PlanPeriod) => Promise<string>
  readonly subscriptions: Subscriptions
  readonly later: (ms: number) => void
}

function setup(options: { gateway?: 'fake' | 'none'; mode?: 'test' | 'live' } = {}): Setup {
  let now = START
  const clock = { now: () => now }
  const store = new MemoryBilling()
  const catalog = new MemoryCatalog([
    { id: 'free', name: 'Free' },
    { id: 'plus', name: 'Plus', prices: [300, 1800] },
    { id: 'pro', name: 'Pro', prices: [700, 4200] }
  ])
  const prices = {
    currentPrice: (planId: string, period: PlanPeriod): Promise<StoredPrice | null> =>
      Promise.resolve(catalog.prices.find((price) => price.planId === planId && price.period === period) ?? null),
    priceById: (id: string) => catalog.priceById(id)
  }
  const fake = new FakePaymentGateway(clock, 'secret', options.mode ?? PAYMENT_MODE.Test)
  for (const price of catalog.prices) fake.sell(price, price.amountCents)
  const gateway = options.gateway === 'none' ? new NoPaymentGateway() : fake
  const tags = { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) }
  const warnings: string[] = []
  let ids = 0
  const subscriptions = new Subscriptions(
    store,
    gateway,
    prices,
    new BuyingSwitch(store, tags, clock, true),
    { mode: options.mode ?? PAYMENT_MODE.Test, returnUrl: 'https://quaerentor.test/plans' },
    clock,
    () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    { warn: (message) => void warnings.push(message) }
  )
  const told: Notice[] = []
  const comparison = new SubscriptionComparison(
    store,
    gateway,
    subscriptions,
    {
      tellAdmins: (notice) => {
        told.push(notice)
        return Promise.resolve()
      }
    },
    clock,
    { warn: (message) => void warnings.push(message) }
  )
  /** Ann buys a plan, the payment's webhook arrives, and the id of the subscription at the gateway is answered. */
  const buy = async (planId = 'plus', period: PlanPeriod = PLAN_PERIOD.Month): Promise<string> => {
    await store.saveBuying(BUYING.Everyone, null, ADMIN, START)
    const checkout = await subscriptions.startCheckout(ANN, { planId, period })
    if (!checkout.ok) throw new Error(checkout.error)
    const checkoutId = fake.checkoutIds().at(-1) ?? ''
    const { body, headers } = fake.pay(checkoutId)
    await subscriptions.handle(await subscriptions.receive(body, headers))
    return fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? ''
  }
  return {
    comparison,
    store,
    fake,
    warnings,
    told,
    buy,
    subscriptions,
    later: (ms: number): void => {
      now = new Date(now.getTime() + ms)
    }
  }
}

describe('the daily comparison with the gateway (task 17.12)', () => {
  it('does nothing and tells nobody when no gateway is set', async () => {
    const { comparison, told, warnings } = setup({ gateway: 'none' })

    expect(comparison.available).toBe(false)
    expect(await comparison.compareAll()).toBeNull()
    expect(await comparison.compareUser(ANN.id)).toBeNull()
    expect(told).toEqual([])
    expect(warnings).toEqual([])
  })

  it('brings a renewal whose webhook never came to the gateway’s state, tells the admins once, and a second pass changes nothing', async () => {
    const { comparison, store, fake, buy, told, later } = setup()
    const id = await buy()
    const before = store.only(ANN.id)
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Paid)

    expect(await comparison.compareAll()).toEqual({
      checked: 1,
      repaired: 1,
      serviceOnly: 0,
      gatewayOnly: 0,
      unreached: 0
    })

    const after = store.only(ANN.id)
    expect(after.periodEnd?.getTime()).toBe((before.periodEnd?.getTime() ?? 0) + 30 * DAY_MS)
    expect(after.state).toBe(SUBSCRIPTION_STATE.Active)
    expect(told).toEqual([
      {
        kind: NOTIFICATION_KIND.SubscriptionsRepaired,
        params: { repaired: 1, serviceOnly: 0, gatewayOnly: 0 }
      }
    ])

    later(1000)
    expect(await comparison.compareAll()).toEqual({
      checked: 1,
      repaired: 0,
      serviceOnly: 0,
      gatewayOnly: 0,
      unreached: 0
    })
    expect(store.only(ANN.id)).toEqual(after)
    expect(told).toHaveLength(1)
  })

  it('ends a subscription that the gateway ended, and the plan of the user follows', async () => {
    const { comparison, store, fake, buy, later } = setup()
    const id = await buy('pro')
    expect(store.plans.get(ANN.id)).toBe('pro')
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Ended)

    await comparison.compareAll()

    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: END_REASON.Gateway })
    expect(store.plans.get(ANN.id)).toBe('free')
  })

  it('ends a subscription whose refund or dispute webhook never came, cancels it at the gateway, and a second pass changes nothing', async () => {
    const { comparison, store, fake, buy, later, told } = setup()
    const id = await buy('pro')
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Refunded)

    expect(await comparison.compareAll()).toMatchObject({ checked: 1, repaired: 1 })

    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: END_REASON.Refund })
    expect(store.plans.get(ANN.id)).toBe('free')
    expect(fake.calls).toContain(`cancel ${CANCEL_WHEN.Now}`)
    expect(told).toHaveLength(1)
    const kept = store.only(ANN.id)
    later(1000)
    expect(await comparison.compareAll()).toMatchObject({ checked: 0, repaired: 0 })
    expect(store.only(ANN.id)).toEqual(kept)

    const second = await buy('plus')
    later(1000)
    fake.happen(second, GATEWAY_EVENT.Disputed)
    await comparison.compareAll()
    expect(store.subscriptions.size).toBe(2)
    expect([...store.subscriptions.values()].map((each) => each.endReason).toSorted()).toEqual([
      END_REASON.Dispute,
      END_REASON.Refund
    ])
  })

  it('leaves a subscription as it was when the refunds cannot be read whole, and ends it at the next pass', async () => {
    const { comparison, store, fake, buy, later } = setup()
    const id = await buy()
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Refunded)
    const paymentLosses = fake.paymentLosses.bind(fake)
    fake.paymentLosses = () => Promise.reject(new GatewayRefused('the transactions stopped at the second page'))

    expect(await comparison.compareAll()).toMatchObject({ repaired: 0 })
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)

    fake.paymentLosses = paymentLosses
    later(1000)
    await comparison.compareAll()
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ended)
  })

  it('takes a cancellation and a failed renewal that no webhook told', async () => {
    const { comparison, store, fake, buy, later } = setup()
    const id = await buy()
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Cancelled)
    await comparison.compareAll()
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ending)

    later(1000)
    fake.happen(id, GATEWAY_EVENT.PaymentFailed)
    await comparison.compareAll()
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.PastDue)
    expect(store.plans.get(ANN.id)).toBe('plus')
  })

  it('takes a plan the gateway changed', async () => {
    const { comparison, store, fake, buy, later } = setup()
    const id = await buy('plus')
    later(1000)
    await fake.changePlan(id, { planId: 'pro', period: PLAN_PERIOD.Month, amountCents: 700, currency: 'USD' }, 'none')

    await comparison.compareAll()

    expect(store.only(ANN.id)).toMatchObject({ planId: 'pro' })
    expect(store.plans.get(ANN.id)).toBe('pro')
  })

  it('tells a subscription that the gateway does not know and never changes it', async () => {
    const { comparison, store, buy, told, later } = setup()
    await buy()
    const held = store.only(ANN.id)
    store.subscriptions.set(held.id, { ...held, gatewaySubscriptionId: 'sub_unknown' })
    const kept = store.only(ANN.id)
    later(1000)

    expect(await comparison.compareAll()).toMatchObject({ serviceOnly: 1, repaired: 0 })

    expect(store.only(ANN.id)).toEqual(kept)
    expect(told).toEqual([
      // The subscription the gateway does hold is, for the service, one it has no record of
      { kind: NOTIFICATION_KIND.SubscriptionsRepaired, params: { repaired: 0, serviceOnly: 1, gatewayOnly: 1 } }
    ])
  })

  it('tells a subscription that only the gateway holds and changes nothing', async () => {
    const { comparison, store, fake, told, later } = setup()
    await fake.startCheckout({
      checkoutId: 'made-elsewhere',
      planId: 'plus',
      period: PLAN_PERIOD.Month,
      amountCents: 300,
      currency: 'USD',
      email: null,
      returnUrl: 'https://quaerentor.test/plans',
      testOffer: null
    })
    fake.pay('made-elsewhere')
    later(1000)

    expect(await comparison.compareAll()).toEqual({
      checked: 0,
      repaired: 0,
      serviceOnly: 0,
      gatewayOnly: 1,
      unreached: 0
    })

    expect(store.subscriptions.size).toBe(0)
    expect(told).toEqual([
      { kind: NOTIFICATION_KIND.SubscriptionsRepaired, params: { repaired: 0, serviceOnly: 0, gatewayOnly: 1 } }
    ])
  })

  it('tells nobody when both sides agree', async () => {
    const { comparison, buy, told } = setup()
    await buy()

    expect(await comparison.compareAll()).toEqual({
      checked: 1,
      repaired: 0,
      serviceOnly: 0,
      gatewayOnly: 0,
      unreached: 0
    })
    expect(told).toEqual([])
  })

  it('changes no plan while the gateway does not answer, and rings nobody', async () => {
    const { comparison, store, fake, buy, told, warnings, later } = setup()
    const id = await buy()
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Ended)
    const kept = store.only(ANN.id)
    fake.refuseWith('the gateway is down')

    expect(await comparison.compareAll()).toEqual({
      checked: 0,
      repaired: 0,
      serviceOnly: 0,
      gatewayOnly: 0,
      unreached: 1
    })

    expect(store.only(ANN.id)).toEqual(kept)
    expect(store.plans.get(ANN.id)).toBe('plus')
    expect(told).toEqual([])
    expect(warnings.some((line) => line.includes('the gateway is down'))).toBe(true)

    fake.refuseWith(null)
    await comparison.compareAll()
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ended)
  })

  it('repairs what it could read when the list of the gateway’s subscriptions is refused, and counts no subscription of the gateway only', async () => {
    const { comparison, store, fake, buy, told, later } = setup()
    const id = await buy()
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Cancelled)
    fake.subscriptionIds = () => Promise.reject(new GatewayRefused('the list stopped at the second page'))

    expect(await comparison.compareAll()).toEqual({
      checked: 1,
      repaired: 1,
      serviceOnly: 0,
      gatewayOnly: 0,
      unreached: 0
    })

    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ending)
    expect(told).toHaveLength(1)
  })

  it('compares a subscription with the store of its own mode only', async () => {
    const { comparison, store, fake, buy, later } = setup()
    const id = await buy()
    const held = store.only(ANN.id)
    store.subscriptions.set(held.id, { ...held, mode: PAYMENT_MODE.Live })
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Ended)

    expect(await comparison.compareAll()).toMatchObject({ checked: 0, repaired: 0 })
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)
  })

  it('runs one pass at a time', async () => {
    const { comparison, buy, fake, later } = setup()
    await buy()
    later(1000)
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => (release = resolve))
    const read = fake.readSubscription.bind(fake)
    fake.readSubscription = async (id) => {
      await held
      return read(id)
    }

    const first = comparison.compareAll()
    const second = await comparison.compareAll()
    const user = await comparison.compareUser(ANN.id)
    release()

    expect(second).toBeNull()
    expect(user).toBeNull()
    expect(await first).toMatchObject({ checked: 1 })
  })

  it('compares the subscriptions of one user, for an admin, and tells what it repaired', async () => {
    const { comparison, fake, buy, told, store, later } = setup()
    const id = await buy()
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Ended)

    expect(await comparison.compareUser(ANN.id)).toEqual({
      checked: 1,
      repaired: 1,
      serviceOnly: 0,
      gatewayOnly: 0,
      unreached: 0
    })

    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ended)
    expect(told).toEqual([
      { kind: NOTIFICATION_KIND.SubscriptionsRepaired, params: { repaired: 1, serviceOnly: 0, gatewayOnly: 0 } }
    ])
    expect(await comparison.compareUser('00000000-0000-4000-8000-0000000000ff')).toEqual({
      checked: 0,
      repaired: 0,
      serviceOnly: 0,
      gatewayOnly: 0,
      unreached: 0
    })
  })

  it('leaves a newer webhook standing: a reading made before it does not undo it, and the late webhook that the repair already met changes nothing twice', async () => {
    const { comparison, store, fake, buy, subscriptions, later } = setup()
    const id = await buy()
    later(1000)
    const late = fake.happen(id, GATEWAY_EVENT.Ended)

    await comparison.compareAll()
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ended)
    const kept = store.only(ANN.id)

    later(1000)
    expect(await subscriptions.handle(await subscriptions.receive(late.body, late.headers))).toBe('older')
    expect(store.only(ANN.id)).toEqual(kept)
    expect(store.plans.get(ANN.id)).toBe('free')
  })

  it('lets an error that is not the gateway’s refusal through, and is free for the next pass after it', async () => {
    const { comparison, buy, fake } = setup()
    await buy()
    const read = fake.readSubscription.bind(fake)
    fake.readSubscription = () => Promise.reject(new TypeError('a bug'))
    await expect(comparison.compareAll()).rejects.toThrow('a bug')
    fake.readSubscription = read
    fake.subscriptionIds = () => Promise.reject(new TypeError('another bug'))
    await expect(comparison.compareAll()).rejects.toThrow('another bug')
    fake.subscriptionIds = () => Promise.resolve([])
    fake.paymentLosses = () => Promise.reject(new TypeError('a third bug'))
    await expect(comparison.compareUser(ANN.id)).rejects.toThrow('a third bug')
    fake.paymentLosses = () => Promise.resolve(new Map())

    expect(await comparison.compareUser(ANN.id)).toMatchObject({ checked: 1 })
  })

  it('takes a reading with no end of the period and no plan as the same plan, and a subscription with no end kept as one paid again', async () => {
    const { comparison, store, fake, buy, later } = setup()
    const id = await buy()
    const read = fake.readSubscription.bind(fake)
    fake.readSubscription = async (each) => {
      const there = await read(each)
      return there && { ...there, plan: null, periodEnd: null }
    }
    later(1000)
    expect(await comparison.compareAll()).toMatchObject({ checked: 1, repaired: 0 })

    fake.readSubscription = read
    const held = store.only(ANN.id)
    store.subscriptions.set(held.id, { ...held, periodEnd: null })
    later(1000)
    fake.happen(id, GATEWAY_EVENT.Updated)
    expect(await comparison.compareAll()).toMatchObject({ repaired: 1 })
    expect(store.only(ANN.id).periodEnd).not.toBeNull()
  })

  it('leaves a reading of another mode than its subscription’s alone, and the subscriptions of another gateway to their own', async () => {
    const { comparison, store, fake, buy, later } = setup()
    await buy()
    const held = store.only(ANN.id)
    const read = fake.readSubscription.bind(fake)
    fake.readSubscription = async (each) => {
      const there = await read(each)
      return there && { ...there, mode: PAYMENT_MODE.Live, state: SUBSCRIPTION_STATE.Ended }
    }
    later(1000)
    expect(await comparison.compareAll()).toMatchObject({ checked: 1, repaired: 0 })
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)

    store.subscriptions.set(held.id, { ...held, gateway: 'creem' })
    expect(await comparison.compareUser(ANN.id)).toMatchObject({ checked: 0 })
  })

  it('reads the subscriptions a page after another, however many there are', async () => {
    const { comparison, store, buy, later } = setup()
    await buy()
    const held = store.only(ANN.id)
    for (let each = 0; each < 150; each++) {
      const id = `00000000-0000-4000-8000-${String(each + 1000).padStart(12, '0')}`
      store.subscriptions.set(id, { ...held, id, userId: null, gatewaySubscriptionId: `sub_lost_${String(each)}` })
    }
    later(1000)

    expect(await comparison.compareAll()).toMatchObject({ checked: 151, serviceOnly: 150, repaired: 0 })
  })
})
