import {
  BUYING,
  PAYMENT_MODE,
  type PaymentMode,
  PLAN_PERIOD,
  type PlanPeriod,
  SUBSCRIPTION_STATE,
  TEST_EVENT,
  TEST_OFFER
} from '@quaerentor/contracts'
import { EVENT_OUTCOME, type EventOutcome } from '../../src/billing/application/billing-store.js'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import { GATEWAY_EVENT, GatewayRefused } from '../../src/billing/application/payment-gateway.js'
import type { StoredPrice } from '../../src/billing/application/plan-catalog.js'
import { BILLING_REFUSAL, endingInBothStores, Subscriptions } from '../../src/billing/application/subscriptions.js'
import { END_REASON, isBigger, SMALLER_PLAN_LEAD_MS } from '../../src/billing/application/subscription-rules.js'
import { type FakeDelivery, FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { NoPaymentGateway } from '../../src/billing/infrastructure/no-payment-gateway.js'
import { MemoryBilling } from '../support/memory-billing.js'
import { MemoryCatalog } from '../support/memory-catalog.js'
import type { UserTagReader } from '../../src/user-tags/index.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com' }
const BOB = { id: '00000000-0000-4000-8000-00000000000b', email: 'bob@example.com' }
const ADMIN = '00000000-0000-4000-8000-0000000000aa'
const START = new Date('2027-01-10T12:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000

/** The tags of the users, as the switch reads them. */
class Tags implements UserTagReader {
  private readonly tags: { id: string; title: string; colour: 'blue'; createdAt: string; updatedAt: string }[] = []
  private readonly held = new Map<string, string[]>()

  create(title: string): Promise<{ id: string }> {
    const id = `00000000-0000-4000-8000-${String(this.tags.length + 1).padStart(12, '7')}`
    this.tags.push({ id, title, colour: 'blue', createdAt: START.toISOString(), updatedAt: START.toISOString() })
    return Promise.resolve({ id })
  }

  assign(userId: string, tagId: string): Promise<void> {
    this.held.set(userId, [...(this.held.get(userId) ?? []), tagId])
    return Promise.resolve()
  }

  tagsOf(userId: string): ReturnType<UserTagReader['tagsOf']> {
    const ids = this.held.get(userId) ?? []
    return Promise.resolve(this.tags.filter(({ id }) => ids.includes(id)) as never)
  }

  all(): ReturnType<UserTagReader['all']> {
    return Promise.resolve(this.tags as never)
  }
}

/** The subscriptions over a store, a fake gateway and a catalog in memory, and what a test drives them by. */
interface Setup {
  readonly subscriptions: Subscriptions
  readonly store: MemoryBilling
  readonly fake: FakePaymentGateway
  readonly tags: Tags
  readonly buying: BuyingSwitch
  readonly catalog: MemoryCatalog
  readonly warnings: string[]
  readonly deliver: (delivery: FakeDelivery) => Promise<EventOutcome | null>
  readonly open: () => Promise<void>
  readonly buy: (planId?: string, period?: PlanPeriod) => Promise<string>
  readonly later: (ms: number) => void
}

function setup(options: { gateway?: 'fake' | 'none'; mode?: PaymentMode } = {}): Setup {
  const mode = options.mode ?? PAYMENT_MODE.Test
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
      Promise.resolve(
        catalog.prices.find(
          (price) => price.planId === planId && price.period === period && !catalog.retired.has(price.id)
        ) ?? null
      ),
    priceById: (id: string) => catalog.priceById(id)
  }
  const fake = new FakePaymentGateway(clock, 'secret', mode)
  for (const price of catalog.prices) fake.sell(price, price.amountCents)
  const tags = new Tags()
  const buying = new BuyingSwitch(store, tags, clock, true)
  const warnings: string[] = []
  let ids = 0
  const subscriptions = new Subscriptions(
    store,
    options.gateway === 'none' ? new NoPaymentGateway() : fake,
    prices,
    buying,
    { mode, returnUrl: 'https://quaerentor.test/plans?checkout=done' },
    clock,
    () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    { warn: (message) => void warnings.push(message) }
  )
  /** The gateway's call reaches the route: stored, then handled. */
  const deliver = async ({ body, headers }: FakeDelivery): Promise<EventOutcome | null> => {
    const key = await subscriptions.receive(body, headers)
    return subscriptions.handle(key)
  }
  const open = (): Promise<void> => store.saveBuying(BUYING.Everyone, null, ADMIN, START)
  /** Ann buys a plan and pays it. */
  const buy = async (planId = 'plus', period: PlanPeriod = PLAN_PERIOD.Month): Promise<string> => {
    const checkout = await subscriptions.startCheckout(ANN, { planId, period })
    if (!checkout.ok) throw new Error(checkout.error)
    const checkoutId = fake.checkoutIds().at(-1) ?? ''
    await deliver(fake.pay(checkoutId))
    return fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? ''
  }
  return {
    subscriptions,
    store,
    fake,
    tags,
    buying,
    catalog,
    warnings,
    deliver,
    open,
    buy,
    later: (ms: number): void => {
      now = new Date(now.getTime() + ms)
    }
  }
}

describe('the switch of buying (task 17.3)', () => {
  it('is closed before an admin sets it: the prices are shown and no checkout is made', async () => {
    const { subscriptions, fake } = setup()

    expect(await subscriptions.buyingStatus(ANN.id)).toMatchObject({ open: false })
    expect(await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.BuyingClosed
    })
    expect(fake.calls).toEqual([])
  })

  it('opens for the people with the chosen tag only, and to no one who is not signed in', async () => {
    const { subscriptions, tags, buying } = setup()
    const tag = await tags.create('Early')
    await tags.assign(ANN.id, tag.id)

    expect(await buying.set({ position: BUYING.Tagged, tagId: tag.id }, ADMIN)).toMatchObject({ ok: true })

    expect((await subscriptions.buyingStatus(ANN.id)).open).toBe(true)
    expect((await subscriptions.buyingStatus(BOB.id)).open).toBe(false)
    expect((await subscriptions.buyingStatus(null)).open).toBe(false)
    expect((await subscriptions.startCheckout(BOB, { planId: 'plus', period: PLAN_PERIOD.Month })).ok).toBe(false)
    expect((await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })).ok).toBe(true)
  })

  it('opens to everyone, signed in or not, and says where no payment is taken', async () => {
    const { subscriptions, buying } = setup()

    await buying.set({ position: BUYING.Everyone, tagId: null }, ADMIN)

    const status = await subscriptions.buyingStatus(null)
    expect(status.open).toBe(true)
    expect(status.unpaidRegions).toEqual(expect.arrayContaining(['UA-43', 'UA-14', 'UA-09', 'UA-65', 'UA-23']))
  })

  it('refuses a tag that is not there, and tells the admin the tag, who set it and when', async () => {
    const { buying, tags } = setup()
    const tag = await tags.create('Reviewers')

    expect(await buying.set({ position: BUYING.Tagged, tagId: '00000000-0000-4000-8000-0000000000ff' }, ADMIN)).toEqual(
      {
        ok: false,
        error: 'tag-not-found'
      }
    )
    await buying.set({ position: BUYING.Tagged, tagId: tag.id }, ADMIN)
    expect(await buying.forAdmin()).toEqual({
      position: BUYING.Tagged,
      tag: { id: tag.id, title: 'Reviewers' },
      tags: [{ id: tag.id, title: 'Reviewers' }],
      changedAt: START.toISOString(),
      changedBy: { id: ADMIN, email: null },
      liveStore: true
    })
  })
})

describe('the checkout (task 17.3)', () => {
  it('is made at the current price, and its payment makes the subscription whose plan the user then has', async () => {
    const { subscriptions, store, open, buy } = setup()
    await open()

    await buy('pro', PLAN_PERIOD.Year)

    expect(store.only(ANN.id)).toMatchObject({
      planId: 'pro',
      period: PLAN_PERIOD.Year,
      priceId: 'pro-year',
      state: SUBSCRIPTION_STATE.Active,
      mode: PAYMENT_MODE.Test,
      gateway: 'fake'
    })
    expect(store.plans.get(ANN.id)).toBe('pro')
    expect((await subscriptions.mine(ANN.id)).subscription).toMatchObject({
      planId: 'pro',
      period: 'year',
      mode: 'test',
      price: { amountCents: 4200, currency: 'USD' },
      next: null
    })
  })

  it('is refused to a user who holds a plan, for a plan with no price, and when the gateway refuses', async () => {
    const { subscriptions, fake, open, buy, warnings } = setup()
    await open()

    expect((await subscriptions.startCheckout(ANN, { planId: 'free', period: PLAN_PERIOD.Month })).ok).toBe(false)
    fake.refuseWith('down')
    expect(await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.GatewayRefused
    })
    expect(warnings.join()).toContain('down')
    fake.refuseWith(null)
    await buy()
    expect(await subscriptions.startCheckout(ANN, { planId: 'pro', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.SubscriptionExists
    })
  })

  it('ends at once, and cancels at the gateway, a second checkout that was paid while the first holds a plan', async () => {
    const { subscriptions, fake, open, deliver, store, warnings } = setup()
    await open()
    await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })
    await subscriptions.startCheckout(ANN, { planId: 'pro', period: PLAN_PERIOD.Month })
    const [first = '', second = ''] = fake.checkoutIds()

    await deliver(fake.pay(first))
    await deliver(fake.pay(second))

    const rows = [...store.subscriptions.values()]
    expect(rows.map(({ planId, state, endReason }) => [planId, state, endReason])).toEqual([
      ['plus', 'active', null],
      ['pro', 'ended', 'duplicate']
    ])
    expect(store.plans.get(ANN.id)).toBe('plus')
    expect(fake.calls.at(-1)).toBe('cancel now')
    expect(warnings.join()).toContain('refund its payment')
  })

  it('ends at once a checkout paid after its account asked to be deleted', async () => {
    const { subscriptions, fake, open, deliver, store } = setup()
    await open()
    await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })
    store.deleting.add(ANN.id)

    await deliver(fake.pay(fake.checkoutIds()[0] ?? ''))

    expect(store.only(ANN.id)).toMatchObject({ state: 'ended', endReason: END_REASON.Deletion })
    expect(store.plans.get(ANN.id)).toBe('free')
    expect(fake.calls.at(-1)).toBe('cancel now')
  })

  it('gives no plan for an event whose mode is not its checkout’s', async () => {
    const { subscriptions, fake, open, deliver, store } = setup()
    await open()
    await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })
    const checkoutId = fake.checkoutIds()[0] ?? ''
    const kept = store.checkouts.get(checkoutId)
    if (kept !== undefined) store.checkouts.set(checkoutId, { ...kept, mode: PAYMENT_MODE.Live })

    expect(await deliver(fake.pay(checkoutId))).toBe(EVENT_OUTCOME.NoBuyer)
    expect(store.subscriptions.size).toBe(0)
  })

  it('is refused with no gateway set, and nothing is sold', async () => {
    const { subscriptions, open } = setup({ gateway: 'none' })
    await open()

    expect(await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.GatewayRefused
    })
    expect(subscriptions.hasGateway).toBe(false)
  })

  it('a subscription of no checkout of the service is kept aside, with no buyer', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    const subscriptionId = await buy()
    store.subscriptions.clear()
    store.checkouts.clear()

    expect(await subscriptions.handle({ gateway: 'fake', id: 'none' })).toBeNull()
    const renewal = fake.happen(subscriptionId, GATEWAY_EVENT.Paid)
    const outcome = await subscriptions.handle(await subscriptions.receive(renewal.body, renewal.headers))

    expect(outcome).toBe(EVENT_OUTCOME.NoBuyer)
  })
})

describe('the webhooks (task 17.3)', () => {
  it('renews a subscription: the period moves on, the plan stays', async () => {
    const { fake, open, buy, deliver, store } = setup()
    await open()
    const id = await buy()
    const first = store.only(ANN.id).periodEnd?.getTime() ?? 0

    expect(await deliver(fake.happen(id, GATEWAY_EVENT.Paid))).toBe(EVENT_OUTCOME.Applied)

    expect(store.only(ANN.id).periodEnd?.getTime()).toBe(first + 30 * DAY_MS)
    expect(store.plans.get(ANN.id)).toBe('plus')
  })

  it('keeps the plan while a failed renewal is tried again, and drops to Free when the tries end', async () => {
    const { fake, open, buy, deliver, store, later } = setup()
    await open()
    const id = await buy()

    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.PastDue)
    expect(store.plans.get(ANN.id)).toBe('plus')
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Ended))

    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: END_REASON.Gateway })
    expect(store.plans.get(ANN.id)).toBe('free')
  })

  it('keeps a cancelled plan to the end of the period, then drops to Free', async () => {
    const { fake, open, buy, deliver, store, later } = setup()
    await open()
    const id = await buy()

    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Cancelled))
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ending)
    expect(store.plans.get(ANN.id)).toBe('plus')
    later(30 * DAY_MS)
    await deliver(fake.happen(id, GATEWAY_EVENT.Ended))
    expect(store.plans.get(ANN.id)).toBe('free')
  })

  it.each([
    [GATEWAY_EVENT.Refunded, END_REASON.Refund],
    [GATEWAY_EVENT.Disputed, END_REASON.Dispute]
  ] as const)('ends the paid plan at once on %s, and tells the gateway to cancel', async (kind, reason) => {
    const { fake, open, buy, deliver, store, later } = setup()
    await open()
    const id = await buy()

    later(1000)
    await deliver(fake.happen(id, kind))

    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: reason })
    expect(store.plans.get(ANN.id)).toBe('free')
    expect(fake.calls.at(-1)).toBe('cancel now')
  })

  it('handles an event once, however often it comes', async () => {
    const { fake, open, buy, subscriptions, store, later } = setup()
    await open()
    const id = await buy()
    later(1000)
    const delivery = fake.happen(id, GATEWAY_EVENT.Paid)

    const key = await subscriptions.receive(delivery.body, delivery.headers)
    expect(await subscriptions.handle(key)).toBe(EVENT_OUTCOME.Applied)
    const once = store.only(ANN.id).periodEnd

    expect(await subscriptions.receive(delivery.body, delivery.headers)).toEqual(key)
    expect(await subscriptions.handle(key)).toBeNull()
    expect(store.only(ANN.id).periodEnd).toEqual(once)
    expect(store.events.size).toBe(2)
  })

  it('takes events in any order: an older one never undoes a newer one', async () => {
    const { fake, open, buy, deliver, store, later } = setup()
    await open()
    const id = await buy()
    later(60_000)
    const failedBefore = fake.happen(id, GATEWAY_EVENT.PaymentFailed, new Date(START.getTime() + 30_000))
    const endedAfter = fake.happen(id, GATEWAY_EVENT.Ended)

    await deliver(endedAfter)
    expect(await deliver(failedBefore)).toBe(EVENT_OUTCOME.Older)

    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ended)
    expect(store.plans.get(ANN.id)).toBe('free')
  })

  it('makes the subscription from an event that comes before the checkout’s own', async () => {
    const { subscriptions, fake, open, deliver, store, later } = setup()
    await open()
    await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })
    const checkoutId = fake.checkoutIds()[0] ?? ''
    const payment = fake.pay(checkoutId)
    later(1000)
    const renewal = fake.happen(fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? '', GATEWAY_EVENT.Paid)

    await deliver(renewal)
    expect(await deliver(payment)).toBe(EVENT_OUTCOME.Older)

    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)
    expect(store.plans.get(ANN.id)).toBe('plus')
  })

  it('refuses a call whose signature does not hold, and stores nothing of it', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    const id = await buy()
    const { body } = fake.happen(id, GATEWAY_EVENT.Ended)

    await expect(subscriptions.receive(body, { 'fake-signature': 'f'.repeat(64) })).rejects.toThrow('signature')
    expect(store.events.size).toBe(1)
  })

  it('leaves an event whose handling failed for the job, which takes it after a minute', async () => {
    const { subscriptions, fake, open, buy, store, later } = setup()
    await open()
    const id = await buy()
    later(1000)
    const delivery = fake.happen(id, GATEWAY_EVENT.Cancelled)
    await subscriptions.receive(delivery.body, delivery.headers)

    await subscriptions.settle()
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)
    later(61_000)
    await subscriptions.settle()
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ending)
  })
})

describe('the changes of a plan (task 17.3)', () => {
  it('orders the plans by the price of a month, and a year above a month of the same plan', () => {
    expect(isBigger({ monthCents: 300, period: 'month' }, { monthCents: 700, period: 'month' })).toBe(true)
    expect(isBigger({ monthCents: 300, period: 'month' }, { monthCents: 300, period: 'year' })).toBe(true)
    expect(isBigger({ monthCents: 300, period: 'year' }, { monthCents: 700, period: 'month' })).toBe(true)
    expect(isBigger({ monthCents: 300, period: 'year' }, { monthCents: 300, period: 'month' })).toBe(false)
    expect(isBigger({ monthCents: 700, period: 'month' }, { monthCents: 300, period: 'year' })).toBe(false)
  })

  it('begins a bigger plan at once with the difference charged, and the limits follow', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    await buy()

    const changed = await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })

    expect(changed).toMatchObject({ ok: true, value: { subscription: { planId: 'pro', next: null } } })
    expect(fake.calls.at(-1)).toBe('changePlan pro month difference')
    expect(store.plans.get(ANN.id)).toBe('pro')
  })

  it('refuses a bigger plan while buying is closed, and a change while the subscription is ending', async () => {
    const { subscriptions, store, open, buy } = setup()
    await open()
    await buy()
    await store.saveBuying(BUYING.Closed, null, ADMIN, START)

    expect(await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.BuyingClosed
    })
    await subscriptions.cancel(ANN.id)
    expect(await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Year })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.Busy
    })
    expect(await subscriptions.change(BOB.id, { planId: 'plus', period: PLAN_PERIOD.Year })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.NotFound
    })
  })

  it('waits with a smaller plan for the end of the paid period, asks it of the gateway with no charge just before, and may be taken back', async () => {
    const { subscriptions, fake, open, buy, store, later, deliver } = setup()
    await open()
    const id = await buy('pro', PLAN_PERIOD.Month)

    expect(await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })).toMatchObject({
      ok: true,
      value: { subscription: { planId: 'pro', next: { planId: 'plus', period: 'month' } } }
    })
    expect(store.plans.get(ANN.id)).toBe('pro')
    await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })
    expect(store.only(ANN.id).nextPriceId).toBeNull()
    await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })

    await subscriptions.settle()
    expect(store.only(ANN.id).planId).toBe('pro')
    later(30 * DAY_MS - SMALLER_PLAN_LEAD_MS + 60_000)
    await subscriptions.settle()

    expect(fake.calls.at(-1)).toBe('changePlan plus month none')
    expect(store.only(ANN.id)).toMatchObject({ planId: 'plus', nextPriceId: null })
    expect(store.plans.get(ANN.id)).toBe('plus')
    // The gateway's own word of the change that follows changes nothing more
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Updated))
    expect(store.only(ANN.id)).toMatchObject({ planId: 'plus', priceId: 'plus-month' })
  })

  it('keeps a waiting smaller plan when the gateway refuses it, for the next run', async () => {
    const { subscriptions, fake, open, buy, store, later, warnings } = setup()
    await open()
    await buy('pro', PLAN_PERIOD.Month)
    await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })
    later(30 * DAY_MS - 60_000)
    fake.refuseWith('down')

    await subscriptions.settle()

    expect(store.only(ANN.id)).toMatchObject({ planId: 'pro', nextPriceId: 'plus-month' })
    expect(warnings.join()).toContain('down')
  })

  it('asks nothing once the paid period has ended: the renewal was charged at the bigger plan, which holds for that period', async () => {
    const { subscriptions, fake, open, buy, store, later } = setup()
    await open()
    await buy('pro', PLAN_PERIOD.Month)
    await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })
    later(30 * DAY_MS + 60_000)

    await subscriptions.settle()

    expect(fake.calls.filter((call) => call.startsWith('changePlan'))).toEqual([])
    expect(store.only(ANN.id)).toMatchObject({ planId: 'pro', nextPriceId: 'plus-month' })
  })

  it('takes the current price of the smaller plan when the waiting one was retired since, if it is not dearer than told', async () => {
    const { subscriptions, fake, open, buy, store, later, catalog, warnings } = setup()
    await open()
    await buy('pro', PLAN_PERIOD.Month)
    await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })
    const price = (id: string, amountCents: number): Promise<void> =>
      catalog.replacePrices(
        'plus',
        [{ id, period: 'month', amountCents, gateway: null, gatewayPriceId: null }],
        ADMIN,
        START
      )
    await price('plus-month-2', 400)
    fake.sell({ planId: 'plus', period: PLAN_PERIOD.Month }, 400)
    later(30 * DAY_MS - 60_000)

    await subscriptions.settle()
    expect(store.only(ANN.id)).toMatchObject({ planId: 'pro', nextPriceId: 'plus-month' })
    expect(warnings.join()).toContain('costs more now than its buyer was told')

    await price('plus-month-3', 250)
    fake.sell({ planId: 'plus', period: PLAN_PERIOD.Month }, 250)
    await subscriptions.settle()
    expect(store.only(ANN.id)).toMatchObject({ planId: 'plus', priceId: 'plus-month-3', nextPriceId: null })
  })

  it('charges one change when two come at once', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    await buy('plus', PLAN_PERIOD.Month)

    const answers = await Promise.all([
      subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month }),
      subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })
    ])

    expect(answers.every(({ ok }) => ok)).toBe(true)
    expect(fake.calls.filter((call) => call.startsWith('changePlan'))).toEqual(['changePlan pro month difference'])
    expect(store.only(ANN.id).planId).toBe('pro')
  })

  it('keeps the user’s cancellation over an event the gateway made before it', async () => {
    const { subscriptions, fake, open, buy, store, later, deliver } = setup()
    await open()
    const id = await buy()
    later(60_000)
    const before = fake.happen(id, GATEWAY_EVENT.Paid, new Date(START.getTime() + 30_000))
    await subscriptions.cancel(ANN.id)

    expect(await deliver(before)).toBe(EVENT_OUTCOME.Older)
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Ending)
  })

  it('a plan the gateway tells that the subscription does not pay becomes its price, the current one of that plan', async () => {
    const { fake, open, buy, store, later, deliver } = setup()
    await open()
    const id = await buy('plus', PLAN_PERIOD.Month)
    await fake.changePlan(
      id,
      { planId: 'pro', period: PLAN_PERIOD.Year, amountCents: 4200, currency: 'USD' },
      'difference'
    )

    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Updated))

    expect(store.only(ANN.id)).toMatchObject({ planId: 'pro', period: 'year', priceId: 'pro-year' })
    expect(store.plans.get(ANN.id)).toBe('pro')
  })
})

describe('the cancellation (task 17.3)', () => {
  it('ends at the end of the paid period, and asking again changes nothing', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    await buy()

    expect(await subscriptions.cancel(ANN.id)).toMatchObject({ ok: true, value: { subscription: { state: 'ending' } } })
    expect(await subscriptions.cancel(ANN.id)).toMatchObject({ ok: true })
    expect(fake.calls.filter((call) => call.startsWith('cancel'))).toEqual(['cancel periodEnd'])
    expect(store.plans.get(ANN.id)).toBe('plus')
    expect(await subscriptions.cancel(BOB.id)).toEqual({ ok: false, error: BILLING_REFUSAL.NotFound })
  })

  it('tells a refusal of the gateway and changes nothing', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    await buy()
    fake.refuseWith('down')

    expect(await subscriptions.cancel(ANN.id)).toEqual({ ok: false, error: BILLING_REFUSAL.GatewayRefused })
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)
  })

  it('is at once when the account is deleted, and the account is on the Free plan', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    await buy()

    await subscriptions.endForDeletion(ANN.id)

    expect(fake.calls.at(-1)).toBe('cancel now')
    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: END_REASON.Deletion })
    expect(store.plans.get(ANN.id)).toBe('free')
    await subscriptions.endForDeletion(ANN.id)
    expect(fake.calls.filter((call) => call === 'cancel now')).toHaveLength(1)
  })

  it('goes on with the deletion when the gateway refuses to cancel a subscription that it ended already', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    const id = await buy()
    await fake.cancel(id, 'now')
    fake.cancel = (): Promise<never> => Promise.reject(new GatewayRefused('already cancelled'))

    await subscriptions.endForDeletion(ANN.id)

    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: END_REASON.Deletion })
  })

  it('stops the deletion when the live store refuses, and the subscription is kept', async () => {
    const { subscriptions, fake, open, buy, store } = setup({ mode: PAYMENT_MODE.Live })
    await open()
    await buy()
    fake.refuseWith('down')

    await expect(subscriptions.endForDeletion(ANN.id)).rejects.toBeInstanceOf(GatewayRefused)
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)
  })

  it('never holds a deletion back for the test store, which charges no real money (17.15)', async () => {
    const { subscriptions, fake, open, buy, store, warnings } = setup()
    await open()
    await buy()
    fake.refuseWith('down')

    await subscriptions.endForDeletion(ANN.id)

    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: END_REASON.Deletion })
    expect(warnings.some((warning) => warning.includes('was not cancelled at the test store'))).toBe(true)
  })
})

describe('the edges of the subscriptions (task 17.3)', () => {
  /** A call of the fake gateway with a body of the test's own, signed as the fake signs. */
  const crafted = (fake: FakePaymentGateway, event: object): FakeDelivery => {
    const body = Buffer.from(JSON.stringify(event))
    return { body, headers: { 'fake-signature': fake.sign(body) }, eventId: 'crafted' }
  }
  const told = {
    subscriptionId: 'sub_crafted',
    customerId: null,
    plan: null,
    state: 'active',
    periodEnd: null,
    checkoutId: null,
    mode: 'test'
  }

  it('acts on nothing for an event of no subscription, of another kind, or of no checkout the service made', async () => {
    const { fake, open, deliver } = setup()
    await open()
    const at = START.toISOString()

    expect(
      await deliver(crafted(fake, { id: 'e1', kind: 'paid', occurredAt: at, mode: 'test', subscription: null }))
    ).toBe(EVENT_OUTCOME.Nothing)
    expect(
      await deliver(crafted(fake, { id: 'e2', kind: 'other', occurredAt: at, mode: 'test', subscription: told }))
    ).toBe(EVENT_OUTCOME.Nothing)
    expect(
      await deliver(crafted(fake, { id: 'e3', kind: 'paid', occurredAt: at, mode: 'test', subscription: told }))
    ).toBe(EVENT_OUTCOME.NoBuyer)
  })

  it('keeps what an event does not tell, and a subscription whose account is erased changes no plan', async () => {
    const { fake, open, buy, deliver, store, later } = setup()
    await open()
    const id = await buy()
    const kept = store.only(ANN.id)
    store.subscriptions.set(kept.id, { ...kept, userId: null })
    store.plans.delete(ANN.id)
    later(1000)

    await deliver(
      crafted(fake, {
        id: 'e4',
        kind: 'paymentFailed',
        occurredAt: new Date(START.getTime() + 1000).toISOString(),
        mode: 'test',
        subscription: { ...told, subscriptionId: id, state: 'pastDue' }
      })
    )

    const after = store.subscriptions.get(kept.id)
    expect(after).toMatchObject({
      state: 'pastDue',
      gatewayCustomerId: kept.gatewayCustomerId,
      periodEnd: kept.periodEnd
    })
    expect(store.plans.has(ANN.id)).toBe(false)
  })

  it('takes the waiting smaller plan when the gateway tells it, and another plan at its current price', async () => {
    const { subscriptions, fake, open, buy, deliver, store, later } = setup()
    await open()
    const id = await buy('pro', PLAN_PERIOD.Month)
    await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })
    const sell = (planId: string, period: PlanPeriod, amountCents: number): Promise<unknown> =>
      fake.changePlan(id, { planId, period, amountCents, currency: 'USD' }, 'none')

    await sell('plus', PLAN_PERIOD.Year, 1800)
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Updated))
    expect(store.only(ANN.id)).toMatchObject({ priceId: 'plus-year', nextPriceId: 'plus-month' })
    await sell('pro', PLAN_PERIOD.Year, 4200)
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Updated))
    expect(store.only(ANN.id)).toMatchObject({ priceId: 'pro-year', nextPriceId: 'plus-month' })
    await sell('plus', PLAN_PERIOD.Month, 300)
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Updated))
    expect(store.only(ANN.id)).toMatchObject({ priceId: 'plus-month', nextPriceId: null })
  })

  it('makes no subscription of a checkout whose price is gone, and answers no subscription to a user with none', async () => {
    const { subscriptions, fake, open, deliver, store } = setup()
    await open()
    await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })
    const checkoutId = fake.checkoutIds()[0] ?? ''
    const kept = store.checkouts.get(checkoutId)
    if (kept !== undefined) store.checkouts.set(checkoutId, { ...kept, priceId: 'gone' })

    expect(await deliver(fake.pay(checkoutId))).toBe(EVENT_OUTCOME.NoBuyer)
    expect(await subscriptions.mine(BOB.id)).toEqual({ subscription: null, given: null })
    expect(await subscriptions.change(ANN.id, { planId: 'gold', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.NotFound
    })
  })

  it('refuses a change to a plan with no price, and answers a subscription with no end of period', async () => {
    const { subscriptions, open, buy, store } = setup()
    await open()
    await buy()
    const kept = store.only(ANN.id)
    store.subscriptions.set(kept.id, { ...kept, periodEnd: null })

    expect(await subscriptions.change(ANN.id, { planId: 'gold', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.NotFound
    })
    expect((await subscriptions.mine(ANN.id)).subscription?.periodEnd).toBeNull()
  })

  it('finds a subscription gone when its turn comes, for a change, a cancellation and the job', async () => {
    const { subscriptions, fake, open, buy, store } = setup()
    await open()
    await buy('pro', PLAN_PERIOD.Month)
    await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })
    const heldBy = store.heldBy.bind(store)
    const withNextDue = store.withNextDue.bind(store)
    const endAfterReading = <T>(read: Promise<readonly T[]>): Promise<readonly T[]> =>
      read.then((found) => {
        const kept = store.only(ANN.id)
        store.subscriptions.set(kept.id, { ...kept, state: 'ended' })
        return found
      })
    store.heldBy = (userId) => endAfterReading(heldBy(userId))
    store.withNextDue = (_from, until, most) => endAfterReading(withNextDue(new Date(0), until, most))

    expect(await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Year })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.NotFound
    })
    expect(await subscriptions.cancel(ANN.id)).toEqual({ ok: false, error: BILLING_REFUSAL.NotFound })
    await subscriptions.settle()
    expect(fake.calls.filter((call) => call.startsWith('changePlan') || call.startsWith('cancel'))).toEqual([])
  })

  it('asks the job nothing for a smaller plan taken back, ended or gone from the catalog, or a period already ended', async () => {
    const { subscriptions, fake, open, buy, store, later, catalog } = setup()
    await open()
    await buy('pro', PLAN_PERIOD.Month)
    await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })
    const withNextDue = store.withNextDue.bind(store)
    store.withNextDue = (_from, until, most) => withNextDue(new Date(0), until, most)
    const kept = store.only(ANN.id)

    store.subscriptions.set(kept.id, { ...kept, nextPriceId: 'nowhere' })
    later(30 * DAY_MS - 60_000)
    await subscriptions.settle()
    catalog.retired.add('plus-month')
    store.subscriptions.set(kept.id, kept)
    await subscriptions.settle()
    catalog.retired.delete('plus-month')
    later(120_000)
    await subscriptions.settle()

    expect(fake.calls.filter((call) => call.startsWith('changePlan'))).toEqual([])
  })

  it('sizes a plan sold by the year alone by a twelfth of it, and a plan with no price as the smallest', async () => {
    const { subscriptions, fake, open, buy, store, catalog } = setup()
    await open()
    await buy('plus', PLAN_PERIOD.Month)
    catalog.retired.add('pro-month')

    expect((await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Year })).ok).toBe(true)
    expect(fake.calls.at(-1)).toBe('changePlan pro year difference')
    catalog.retired.add('pro-year')
    catalog.retired.add('plus-month')
    expect((await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Year })).ok).toBe(true)
    expect(fake.calls.at(-1)).toBe('changePlan plus year difference')
    expect(store.only(ANN.id).planId).toBe('plus')
  })

  it('keeps the time of a newer event over the user’s change, and lets any other failure than the gateway’s through', async () => {
    const { subscriptions, fake, open, buy, deliver, store } = setup()
    await open()
    const id = await buy()
    const ahead = new Date(START.getTime() + 60 * 60_000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Paid, ahead))

    await subscriptions.cancel(ANN.id)
    expect(store.only(ANN.id).lastEventAt).toEqual(ahead)

    store.keepCheckout = () => Promise.reject(new Error('the store is down'))
    await expect(subscriptions.startCheckout(BOB, { planId: 'plus', period: PLAN_PERIOD.Month })).rejects.toThrow(
      'the store is down'
    )
  })
})

describe('the subscriptions of the test store (task 17.15)', () => {
  it('sells a daily product of the test store for a monthly plan, and none in live or for a year', async () => {
    const { subscriptions, fake, open } = setup()
    await open()

    expect(
      (
        await subscriptions.startCheckout(
          ANN,
          { planId: 'plus', period: PLAN_PERIOD.Month },
          undefined,
          TEST_OFFER.Daily
        )
      ).ok
    ).toBe(true)
    expect(fake.calls).toContain('startCheckout')
    expect(
      await subscriptions.startCheckout(BOB, { planId: 'plus', period: PLAN_PERIOD.Year }, undefined, TEST_OFFER.Daily)
    ).toEqual({ ok: false, error: BILLING_REFUSAL.NotFound })

    const live = setup({ mode: PAYMENT_MODE.Live })
    await live.open()
    expect(
      await live.subscriptions.startCheckout(
        ANN,
        { planId: 'plus', period: PLAN_PERIOD.Month },
        undefined,
        TEST_OFFER.Daily
      )
    ).toEqual({ ok: false, error: BILLING_REFUSAL.NotFound })
    expect([subscriptions.mode, live.subscriptions.mode]).toEqual([PAYMENT_MODE.Test, PAYMENT_MODE.Live])
  })

  it('ends a test subscription at once and the plan follows, even when the test store refuses; never in live', async () => {
    const { subscriptions, fake, open, buy, store, warnings } = setup()
    await open()
    await buy('pro')
    expect(store.plans.get(ANN.id)).toBe('pro')
    fake.refuseWith('down')

    const ended = await subscriptions.endTest(ANN.id)

    expect(ended).toEqual({ ok: true, value: { subscription: null, given: null } })
    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: END_REASON.TestEnded })
    expect(store.plans.get(ANN.id)).toBe('free')
    expect(warnings.some((warning) => warning.includes('was not cancelled at the test store'))).toBe(true)
    expect(await setup({ mode: PAYMENT_MODE.Live }).subscriptions.endTest(ANN.id)).toEqual({
      ok: false,
      error: BILLING_REFUSAL.NotFound
    })
  })

  it('takes an event made for a test subscription through the handling of a webhook: failed, renewed, tries ended', async () => {
    const { subscriptions, open, buy, store } = setup()
    await open()
    await buy('pro')

    expect(await subscriptions.sendTestEvent(ANN.id, TEST_EVENT.Failed)).toEqual({
      ok: true,
      value: EVENT_OUTCOME.Applied
    })
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.PastDue)
    expect(store.plans.get(ANN.id)).toBe('pro')
    await subscriptions.sendTestEvent(ANN.id, TEST_EVENT.Renewal)
    expect(store.only(ANN.id).state).toBe(SUBSCRIPTION_STATE.Active)
    await subscriptions.sendTestEvent(ANN.id, TEST_EVENT.TriesEnded)
    expect(store.only(ANN.id)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended, endReason: END_REASON.Gateway })
    expect(store.plans.get(ANN.id)).toBe('free')
    // Nothing is held any more, so nothing is sent
    expect(await subscriptions.sendTestEvent(ANN.id, TEST_EVENT.Renewal)).toEqual({
      ok: false,
      error: BILLING_REFUSAL.NotFound
    })
  })

  it('sends no event for a live subscription, and tells a refusal of the test store', async () => {
    const live = setup({ mode: PAYMENT_MODE.Live })
    await live.open()
    await live.buy()
    expect(await live.subscriptions.sendTestEvent(ANN.id, TEST_EVENT.Refund)).toEqual({
      ok: false,
      error: BILLING_REFUSAL.NotFound
    })

    const { subscriptions, fake, open, buy } = setup()
    await open()
    await buy()
    fake.refuseWith('down')
    expect(await subscriptions.sendTestEvent(ANN.id, TEST_EVENT.Refund)).toEqual({
      ok: false,
      error: BILLING_REFUSAL.GatewayRefused
    })
  })

  it('keeps buying closed whatever the switch says when no live store is set', async () => {
    const store = new MemoryBilling()
    const buying = new BuyingSwitch(store, new Tags(), { now: () => START }, false)
    await store.saveBuying(BUYING.Everyone, null, ADMIN, START)

    expect(await buying.isOpenFor(ANN.id)).toBe(false)
    expect(await buying.forAdmin()).toMatchObject({ position: BUYING.Everyone, liveStore: false })
  })
})

describe('the billing page of the cabinet (task 17.7)', () => {
  it('tells the price the subscription holds, and the price of a smaller plan that waits, whatever the catalog holds now', async () => {
    const { subscriptions, open, buy, catalog } = setup()
    await open()
    await buy('pro', PLAN_PERIOD.Month)
    await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })
    catalog.retired.add('pro-month')

    expect((await subscriptions.mine(ANN.id)).subscription).toMatchObject({
      planId: 'pro',
      price: { amountCents: 700, currency: 'USD' },
      next: { planId: 'plus', period: 'month', price: { amountCents: 300, currency: 'USD' } }
    })
  })

  it('refuses to answer a subscription whose price the catalog lacks, rather than tell a price that is false', async () => {
    const { subscriptions, open, buy, catalog } = setup()
    await open()
    await buy()
    catalog.prices.splice(0, catalog.prices.length)

    await expect(subscriptions.mine(ANN.id)).rejects.toThrow('holds a price that the catalog lacks')
  })

  it("opens the customer's own page at the gateway on the user's subscription, at each press", async () => {
    const { subscriptions, open, buy, fake } = setup()
    await open()
    await buy()

    const first = await subscriptions.customerPage(ANN.id)
    const second = await subscriptions.customerPage(ANN.id)

    expect(first).toMatchObject({ ok: true, value: { url: expect.stringContaining('/customer/') as string } })
    expect(second.ok).toBe(true)
    expect(fake.calls.filter((call) => call === 'customerPage')).toHaveLength(2)
  })

  it("opens the customer's page with buying closed again, and for a subscription that is ending", async () => {
    const { subscriptions, open, buy, store } = setup()
    await open()
    await buy()
    await subscriptions.cancel(ANN.id)
    await store.saveBuying(BUYING.Closed, null, ADMIN, START)

    expect((await subscriptions.customerPage(ANN.id)).ok).toBe(true)
  })

  it('refuses it to a user with no subscription, or a subscription the gateway has no customer for, and tells a refusal of the gateway', async () => {
    const { subscriptions, open, buy, store, fake } = setup()
    await open()

    expect(await subscriptions.customerPage(BOB.id)).toEqual({ ok: false, error: BILLING_REFUSAL.NotFound })
    await buy()
    const kept = store.only(ANN.id)
    store.subscriptions.set(kept.id, { ...kept, gatewayCustomerId: null })
    expect(await subscriptions.customerPage(ANN.id)).toEqual({ ok: false, error: BILLING_REFUSAL.NotFound })
    store.subscriptions.set(kept.id, kept)
    fake.refuseWith('down')
    expect(await subscriptions.customerPage(ANN.id)).toEqual({ ok: false, error: BILLING_REFUSAL.GatewayRefused })
  })

  it('tells the plan an admin gave, in force, beside or instead of a subscription, and none once it is taken back', async () => {
    const { subscriptions, store } = setup()
    const gift = {
      id: 'g1',
      userId: BOB.id,
      planId: 'pro',
      startsAt: START,
      endsAt: null,
      givenBy: ADMIN,
      endedAt: null,
      endReason: null
    }
    store.grants.set('g1', gift)

    expect(await subscriptions.mine(BOB.id)).toEqual({ subscription: null, given: { planId: 'pro' } })
    store.grants.set('g1', { ...gift, endedAt: START, endReason: 'taken-back' })
    expect((await subscriptions.mine(BOB.id)).given).toBeNull()
  })
})

describe('the deletion of an account in both stores (task 17.15)', () => {
  it('ends the live store’s subscriptions first, whose refusal refuses the deletion, then the test store’s', async () => {
    const ended: string[] = []
    const store = (name: string, refuse = false): Pick<Subscriptions, 'endForDeletion'> => ({
      endForDeletion: (userId) => {
        ended.push(`${name} ${userId}`)
        return refuse ? Promise.reject(new GatewayRefused('down')) : Promise.resolve()
      }
    })

    await endingInBothStores(store('live'), store('test')).endForDeletion(ANN.id)
    expect(ended).toEqual([`live ${ANN.id}`, `test ${ANN.id}`])

    await expect(endingInBothStores(store('live', true), store('test')).endForDeletion(BOB.id)).rejects.toBeInstanceOf(
      GatewayRefused
    )
    expect(ended).toEqual([`live ${ANN.id}`, `test ${ANN.id}`, `live ${BOB.id}`])
  })
})
