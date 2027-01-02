import { BUYING, PAYMENT_MODE, PLAN_PERIOD, type PlanPeriod } from '@quaerentor/contracts'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import { GRANT_END, GRANT_FAILURE, PlanGrants } from '../../src/billing/application/plan-grants.js'
import type { StoredPrice } from '../../src/billing/application/plan-catalog.js'
import { BILLING_REFUSAL, Subscriptions } from '../../src/billing/application/subscriptions.js'
import { GATEWAY_EVENT } from '../../src/billing/application/payment-gateway.js'
import { type FakeDelivery, FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { MemoryBilling } from '../support/memory-billing.js'
import { MemoryCatalog } from '../support/memory-catalog.js'
import { MemoryGrants } from '../support/memory-grants.js'
import type { UserTagReader } from '../../src/user-tags/index.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com' }
const ADMIN = '00000000-0000-4000-8000-0000000000aa'
const START = new Date('2027-01-10T12:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000
const IN_A_WEEK = new Date(START.getTime() + 7 * DAY_MS)

function setup(): {
  grants: PlanGrants
  subscriptions: Subscriptions
  store: MemoryBilling
  gifts: MemoryGrants
  fake: FakePaymentGateway
  later: (ms: number) => void
  buy: (planId: string, period?: PlanPeriod) => Promise<string>
  deliver: (delivery: FakeDelivery) => Promise<unknown>
  planOfAnn: () => string | undefined
} {
  let now = START
  const clock = { now: () => now }
  const store = new MemoryBilling()
  const gifts = new MemoryGrants(store)
  const catalog = new MemoryCatalog([
    { id: 'free', name: 'Free' },
    { id: 'plus', name: 'Plus', prices: [300, 1800] },
    { id: 'pro', name: 'Pro', prices: [700, 4200] },
    { id: 'custom', name: 'Contact sales' }
  ])
  const prices = {
    currentPrice: (planId: string, period: PlanPeriod): Promise<StoredPrice | null> =>
      Promise.resolve(catalog.prices.find((price) => price.planId === planId && price.period === period) ?? null),
    priceById: (id: string) => catalog.priceById(id)
  }
  const fake = new FakePaymentGateway(clock, 'secret', PAYMENT_MODE.Live)
  for (const price of catalog.prices) fake.sell(price, price.amountCents)
  const tags = { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) } as unknown as UserTagReader
  let ids = 0
  const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
  const subscriptions = new Subscriptions(
    store,
    fake,
    prices,
    new BuyingSwitch(store, tags, clock, true),
    { mode: PAYMENT_MODE.Live, returnUrl: 'https://quaerentor.test/plans' },
    clock,
    newId,
    { warn: () => undefined }
  )
  void store.saveBuying(BUYING.Everyone, null, ADMIN, START)
  const deliver = async ({ body, headers }: FakeDelivery): Promise<unknown> =>
    subscriptions.handle(await subscriptions.receive(body, headers))
  return {
    deliver,
    grants: new PlanGrants(
      gifts,
      { has: (id) => Promise.resolve(catalog.rows.some((plan) => plan.id === id)) },
      clock,
      newId
    ),
    subscriptions,
    store,
    gifts,
    fake,
    later: (ms) => {
      now = new Date(now.getTime() + ms)
    },
    buy: async (planId, period = PLAN_PERIOD.Month) => {
      const checkout = await subscriptions.startCheckout(ANN, { planId, period })
      if (!checkout.ok) throw new Error(checkout.error)
      const checkoutId = fake.checkoutIds().at(-1) ?? ''
      await deliver(fake.pay(checkoutId))
      return fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? ''
    },
    planOfAnn: () => store.plans.get(ANN.id)
  }
}

const give = (grants: PlanGrants, planId: string, endsAt: Date | null = null): ReturnType<PlanGrants['give']> =>
  grants.give(ANN.id, { planId, endsAt }, ADMIN)

describe('the free subscription (task 17.6)', () => {
  it('gives a user a plan with no end, which they keep until an admin takes it back', async () => {
    const { grants, later, planOfAnn } = setup()

    const given = await give(grants, 'pro')

    expect(given).toMatchObject({
      ok: true,
      value: { plan: 'pro', inForce: { planId: 'pro', endsAt: null, givenBy: ADMIN } }
    })
    later(400 * DAY_MS)
    expect(await grants.endOverdue()).toBe(0)
    expect(planOfAnn()).toBe('pro')
  })

  it('gives a plan with an end, which the job ends by itself when nobody looks, and the user is back on Free', async () => {
    const { grants, later, planOfAnn } = setup()
    await give(grants, 'pro', IN_A_WEEK)
    later(6 * DAY_MS)
    expect(await grants.endOverdue()).toBe(0)
    expect(planOfAnn()).toBe('pro')

    later(2 * DAY_MS)
    expect(await grants.endOverdue()).toBe(1)

    expect(planOfAnn()).toBe('free')
    const after = await grants.of(ANN.id)
    expect(after).toMatchObject({
      ok: true,
      value: { plan: 'free', inForce: null, history: [{ planId: 'pro', endReason: GRANT_END.Expired }] }
    })
    expect(await grants.endOverdue()).toBe(0)
  })

  it('takes a gift back, and the plan follows what else the user holds', async () => {
    const { grants, planOfAnn } = setup()
    const given = await give(grants, 'pro')
    const id = given.ok ? given.value.inForce?.id : undefined

    const taken = await grants.takeBack(ANN.id, id ?? '')

    expect(taken).toMatchObject({
      ok: true,
      value: { plan: 'free', inForce: null, history: [{ endReason: GRANT_END.TakenBack }] }
    })
    expect(planOfAnn()).toBe('free')
    expect(await grants.takeBack(ANN.id, id ?? '')).toEqual({ ok: false, error: GRANT_FAILURE.NoGrant })
  })

  it('takes back only the gift in force of that user', async () => {
    const { grants, planOfAnn } = setup()
    await give(grants, 'pro')

    expect(await grants.takeBack(ANN.id, '00000000-0000-4000-8000-0000000000ee')).toEqual({
      ok: false,
      error: GRANT_FAILURE.NoGrant
    })
    expect(planOfAnn()).toBe('pro')
  })

  it('keeps one gift in force: a new one takes the place of the old, which ends as replaced', async () => {
    const { grants, planOfAnn } = setup()
    await give(grants, 'pro')

    const second = await give(grants, 'plus', IN_A_WEEK)

    expect(planOfAnn()).toBe('plus')
    expect(second).toMatchObject({
      ok: true,
      value: {
        inForce: { planId: 'plus', endsAt: IN_A_WEEK },
        history: [
          { planId: 'plus', endReason: null },
          { planId: 'pro', endReason: GRANT_END.Replaced }
        ]
      }
    })
  })

  it('refuses the Free plan, a plan the catalog lacks, an end that is not in the future, and a user who is not there', async () => {
    const { grants, gifts, later, planOfAnn } = setup()

    expect(await give(grants, 'free')).toEqual({ ok: false, error: GRANT_FAILURE.FreePlan })
    expect(await give(grants, 'gold')).toEqual({ ok: false, error: GRANT_FAILURE.NoSuchPlan })
    expect(await give(grants, 'pro', START)).toEqual({ ok: false, error: GRANT_FAILURE.EndPast })
    later(DAY_MS)
    expect(await give(grants, 'pro', START)).toEqual({ ok: false, error: GRANT_FAILURE.EndPast })
    gifts.missing.add(ANN.id)
    expect(await give(grants, 'pro')).toEqual({ ok: false, error: GRANT_FAILURE.NoSuchUser })
    expect(await grants.of(ANN.id)).toEqual({ ok: false, error: GRANT_FAILURE.NoSuchUser })
    expect(planOfAnn()).toBeUndefined()
  })

  it('counts as no payment: it is no subscription, and nothing is asked of the gateway', async () => {
    const { grants, subscriptions, fake } = setup()

    await give(grants, 'pro')

    expect((await subscriptions.mine(ANN.id)).subscription).toBeNull()
    expect(fake.calls).toEqual([])
  })
})

describe('a user who pays already (task 17.6)', () => {
  it('is given a bigger plan than the one they pay, and the events of their subscription never undo it', async () => {
    const { grants, fake, store, buy, deliver, later, planOfAnn } = setup()
    const subscriptionId = await buy('plus')
    expect(planOfAnn()).toBe('plus')

    expect((await give(grants, 'pro', IN_A_WEEK)).ok).toBe(true)
    expect(planOfAnn()).toBe('pro')
    // The gateway's events go on: a renewal, a cancellation, and the end of the subscription leave the gift as it is
    later(1000)
    await deliver(fake.happen(subscriptionId, GATEWAY_EVENT.Paid))
    expect(planOfAnn()).toBe('pro')
    later(1000)
    await deliver(fake.happen(subscriptionId, GATEWAY_EVENT.Cancelled))
    expect(planOfAnn()).toBe('pro')
    later(1000)
    await deliver(fake.happen(subscriptionId, GATEWAY_EVENT.Ended))
    expect(store.only(ANN.id).state).toBe('ended')
    expect(planOfAnn()).toBe('pro')
  })

  it('falls back to what they pay for when the gift ends, and to Free when nothing else is held', async () => {
    const { grants, buy, later, planOfAnn } = setup()
    await buy('plus')
    await give(grants, 'pro', IN_A_WEEK)

    later(8 * DAY_MS)
    await grants.endOverdue()

    expect(planOfAnn()).toBe('plus')
  })

  it('is on the plan they pay for again when a bigger plan given to them is taken back', async () => {
    const { grants, buy, planOfAnn } = setup()
    await buy('plus')
    const given = await give(grants, 'pro')
    expect(planOfAnn()).toBe('pro')

    const taken = await grants.takeBack(ANN.id, given.ok ? (given.value.inForce?.id ?? '') : '')

    expect(taken).toMatchObject({ ok: true, value: { plan: 'plus', inForce: null } })
    expect(planOfAnn()).toBe('plus')
  })

  it('is given no plan as big as the one they pay, and not the custom plan, which gives less than what they pay for', async () => {
    const { grants, buy, planOfAnn } = setup()
    await buy('pro')

    expect(await give(grants, 'pro')).toEqual({ ok: false, error: GRANT_FAILURE.AlreadyPaying })
    expect(await give(grants, 'plus')).toEqual({ ok: false, error: GRANT_FAILURE.AlreadyPaying })
    expect(await give(grants, 'custom')).toEqual({ ok: false, error: GRANT_FAILURE.AlreadyPaying })
    expect(planOfAnn()).toBe('pro')
    expect(await grants.of(ANN.id)).toMatchObject({ ok: true, value: { history: [] } })
  })

  it('is not charged for what is free: a checkout or a bigger change to a plan the gift covers is refused', async () => {
    const { grants, subscriptions, fake, planOfAnn } = setup()
    await give(grants, 'pro')

    expect(await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.PlanGiven
    })
    expect(await subscriptions.startCheckout(ANN, { planId: 'pro', period: PLAN_PERIOD.Year })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.PlanGiven
    })
    expect(fake.calls).toEqual([])
    expect(planOfAnn()).toBe('pro')
  })

  it('may buy a bigger plan than the one given, which then outweighs the gift and stays when the gift ends', async () => {
    const { grants, subscriptions, buy, later, planOfAnn } = setup()
    await give(grants, 'plus', IN_A_WEEK)

    await buy('pro')
    expect(planOfAnn()).toBe('pro')
    later(8 * DAY_MS)
    await grants.endOverdue()

    expect(planOfAnn()).toBe('pro')
    expect((await subscriptions.mine(ANN.id)).subscription?.planId).toBe('pro')
  })

  it('is refused a bigger change to a plan the gift covers, while a smaller plan and a cancellation stay open', async () => {
    const { grants, subscriptions, buy, store, fake, planOfAnn } = setup()
    await buy('plus')
    await give(grants, 'pro')
    const callsBefore = fake.calls.length

    expect(await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.PlanGiven
    })
    expect(fake.calls).toHaveLength(callsBefore)
    expect((await subscriptions.cancel(ANN.id)).ok).toBe(true)
    expect(store.only(ANN.id).state).toBe('ending')
    expect(planOfAnn()).toBe('pro')
  })

  it('holds the custom plan over a subscription paid before it was given to someone who paid nothing, until it is taken back', async () => {
    const { grants, subscriptions, planOfAnn } = setup()
    const given = await give(grants, 'custom')
    const id = given.ok ? (given.value.inForce?.id ?? '') : ''

    expect(planOfAnn()).toBe('custom')
    expect(await subscriptions.startCheckout(ANN, { planId: 'pro', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.PlanGiven
    })
    expect(planOfAnn()).toBe('custom')
    await grants.takeBack(ANN.id, id)
    expect(planOfAnn()).toBe('free')
  })
})
