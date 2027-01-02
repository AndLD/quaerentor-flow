import { PLAN_PERIOD, type PlanLimits } from '@quaerentor/contracts'
import {
  GatewayRefused,
  type MadePrice,
  type PaymentGateway,
  type PriceToMake
} from '../../src/billing/application/payment-gateway.js'
import { CATALOG_FAILURE, PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { NoPaymentGateway } from '../../src/billing/infrastructure/no-payment-gateway.js'
import { PLANS } from '../../src/plans/index.js'
import { MemoryCatalog } from '../support/memory-catalog.js'

const NUMBERS: PlanLimits = {
  bots: 2,
  topicsPerBot: 10,
  runsPer24Hours: 5,
  fixedItemsPerBot: 3,
  retentionDays: 30,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 3
}
const AT = new Date('2027-01-09T10:00:00Z')
const ADMIN = '00000000-0000-4000-8000-0000000000aa'

/** A gateway that records what it is asked and answers with its own ids, or refuses. */
class RecordingGateway implements Pick<PaymentGateway, 'makePrice'> {
  readonly asked: PriceToMake[] = []
  refuse = false

  makePrice(price: PriceToMake): Promise<MadePrice | null> {
    this.asked.push(price)
    if (this.refuse) return Promise.reject(new GatewayRefused('the test store says no'))
    return Promise.resolve({ gateway: 'test-gateway', gatewayPriceId: `gw-${price.priceId}` })
  }
}

function setup(gateway: Pick<PaymentGateway, 'makePrice'> = new RecordingGateway()): {
  catalog: PlanCatalog
  store: MemoryCatalog
  saved: { plan: string; limits: unknown }[]
} {
  const store = new MemoryCatalog([
    { id: 'free', name: 'Free' },
    { id: 'plus', name: 'Plus', prices: [300, 1800] },
    { id: 'pro', name: 'Pro', prices: [700, 4200] }
  ])
  const saved: { plan: string; limits: unknown }[] = []
  let next = 0
  const catalog = new PlanCatalog(
    store,
    gateway,
    { limitsOfPlan: (plan) => Promise.resolve(PLANS[plan as keyof typeof PLANS]) },
    { now: () => AT },
    () => `new-price-${String(++next)}`,
    (plan, limits) => {
      saved.push({ plan, limits })
      return Promise.resolve()
    }
  )
  return { catalog, store, saved }
}

describe('the catalog of the plans (task 17.2)', () => {
  it('lists to everyone the plans an admin did not hide, in the order set, each with its limits and the current price of a month and of a year', async () => {
    const { catalog } = setup()

    expect(await catalog.listPublic()).toEqual({
      plans: [
        { id: 'free', name: 'Free', limits: PLANS.free, prices: { month: null, year: null } },
        {
          id: 'plus',
          name: 'Plus',
          limits: PLANS.plus,
          prices: { month: { amountCents: 300, currency: 'USD' }, year: { amountCents: 1800, currency: 'USD' } }
        },
        {
          id: 'pro',
          name: 'Pro',
          limits: PLANS.pro,
          prices: { month: { amountCents: 700, currency: 'USD' }, year: { amountCents: 4200, currency: 'USD' } }
        }
      ]
    })
  })

  it('leaves a hidden plan out of the website’s list and keeps it in the admin’s, and shows a plan again when it is switched on', async () => {
    const { catalog } = setup()

    const renamed = await catalog.change('pro', { name: 'Professional', visible: false })

    expect(renamed.ok && renamed.value).toMatchObject({ id: 'pro', name: 'Professional', visible: false })
    expect((await catalog.listPublic()).plans.map(({ id }) => id)).toEqual(['free', 'plus'])
    expect((await catalog.listForAdmin()).plans.map(({ id }) => id)).toEqual(['free', 'plus', 'pro'])
    await catalog.change('pro', { name: 'Professional', visible: true })
    expect((await catalog.listPublic()).plans.map(({ id, name }) => `${id}:${name}`)).toEqual([
      'free:Free',
      'plus:Plus',
      'pro:Professional'
    ])
    expect(await catalog.change('gone', { name: 'Gone', visible: true })).toEqual({
      ok: false,
      error: CATALOG_FAILURE.NotFound
    })
  })

  it('puts the plans in a new order, and refuses a list that leaves one out, names one twice or names one that is not there', async () => {
    const { catalog } = setup()

    const reordered = await catalog.reorder(['pro', 'free', 'plus'])

    expect(reordered.ok && reordered.value.plans.map(({ id, position }) => `${String(position)}:${id}`)).toEqual([
      '1:pro',
      '2:free',
      '3:plus'
    ])
    expect((await catalog.listPublic()).plans.map(({ id }) => id)).toEqual(['pro', 'free', 'plus'])
    for (const ids of [
      ['pro', 'free'],
      ['pro', 'pro', 'free'],
      ['pro', 'free', 'gone'],
      ['pro', 'free', 'plus', 'x']
    ]) {
      expect(await catalog.reorder(ids)).toEqual({ ok: false, error: CATALOG_FAILURE.WrongOrder })
    }
    expect((await catalog.listPublic()).plans.map(({ id }) => id)).toEqual(['pro', 'free', 'plus'])
  })

  it('makes a new price through the port for each period that changed, and the subscriptions made at the old price keep it', async () => {
    const gateway = new RecordingGateway()
    const { catalog } = setup(gateway)
    // What a subscription of 17.3 holds: the id of the price it was made at
    const held = (await catalog.currentPrice('plus', PLAN_PERIOD.Month))?.id ?? ''

    const changed = await catalog.setPrices('plus', { monthCents: 400, yearCents: 1800 }, ADMIN)

    expect(gateway.asked).toEqual([
      { priceId: 'new-price-1', planId: 'plus', period: 'month', amountCents: 400, currency: 'USD' }
    ])
    expect(changed.ok && changed.value.prices).toEqual({
      month: { id: 'new-price-1', amountCents: 400, currency: 'USD', since: AT.toISOString(), atGateway: true },
      year: { id: 'plus-year', amountCents: 1800, currency: 'USD', since: '2027-01-01T00:00:00.000Z', atGateway: false }
    })
    // New subscriptions pay the new price; the one that was made before pays what it was made at
    expect((await catalog.currentPrice('plus', PLAN_PERIOD.Month))?.amountCents).toBe(400)
    expect(await catalog.priceById(held)).toMatchObject({ id: 'plus-month', amountCents: 300, period: 'month' })
    expect((await catalog.listPublic()).plans[1]?.prices.month).toEqual({ amountCents: 400, currency: 'USD' })
  })

  it('makes no price for a period whose amount stayed, and none at all for a change that changes nothing', async () => {
    const gateway = new RecordingGateway()
    const { catalog, store } = setup(gateway)

    const same = await catalog.setPrices('pro', { monthCents: 700, yearCents: 4200 }, ADMIN)

    expect(same.ok).toBe(true)
    expect(gateway.asked).toEqual([])
    expect(store.prices).toHaveLength(4)
    await catalog.setPrices('pro', { monthCents: 700, yearCents: 5000 }, ADMIN)
    expect(gateway.asked.map(({ period }) => period)).toEqual(['year'])
    expect(store.prices.filter(({ planId }) => planId === 'pro')).toHaveLength(3)
  })

  it('keeps the old prices and makes nothing when the gateway refuses, even after it made the first of two', async () => {
    const gateway = new RecordingGateway()
    const { catalog, store } = setup(gateway)
    gateway.refuse = true

    expect(await catalog.setPrices('plus', { monthCents: 500, yearCents: 2500 }, ADMIN)).toEqual({
      ok: false,
      error: CATALOG_FAILURE.GatewayRefused
    })

    expect(store.prices).toHaveLength(4)
    expect(store.retired.size).toBe(0)
    expect((await catalog.currentPrice('plus', PLAN_PERIOD.Year))?.amountCents).toBe(1800)
  })

  it('lets an error of the gateway that is not its refusal pass, since nothing says it is the gateway’s word', async () => {
    const { catalog } = setup({ makePrice: () => Promise.reject(new TypeError('a bug')) })

    await expect(catalog.setPrices('plus', { monthCents: 500, yearCents: 2500 }, ADMIN)).rejects.toThrow('a bug')
  })

  it('keeps the price when no gateway is set, marked as not known at a gateway, for one to make later', async () => {
    const { catalog } = setup(new NoPaymentGateway())

    const changed = await catalog.setPrices('plus', { monthCents: 450, yearCents: 2700 }, ADMIN)

    expect(changed.ok && changed.value.prices.month).toMatchObject({ amountCents: 450, atGateway: false })
    expect(changed.ok && changed.value.prices.year).toMatchObject({ amountCents: 2700, atGateway: false })
  })

  it('refuses a price for the free plan and for a plan that is not there', async () => {
    const { catalog } = setup()

    expect(await catalog.setPrices('free', { monthCents: 100, yearCents: 600 }, ADMIN)).toEqual({
      ok: false,
      error: CATALOG_FAILURE.FreePlan
    })
    expect(await catalog.setPrices('gone', { monthCents: 100, yearCents: 600 }, ADMIN)).toEqual({
      ok: false,
      error: CATALOG_FAILURE.NotFound
    })
    expect(await catalog.currentPrice('free', PLAN_PERIOD.Month)).toBeNull()
    expect(await catalog.currentPrice('gone', PLAN_PERIOD.Month)).toBeNull()
    expect(await catalog.priceById('nothing')).toBeNull()
  })

  it('sets the limits of a plan in the store of the defaults, for a plan that is there alone', async () => {
    const { catalog, saved } = setup()
    const limits: PlanLimits = { ...NUMBERS, bots: 7 }

    const set = await catalog.changeLimits('plus', limits)

    expect(saved).toEqual([{ plan: 'plus', limits }])
    expect(set.ok && set.value.id).toBe('plus')
    expect(await catalog.changeLimits('gone', limits)).toEqual({ ok: false, error: CATALOG_FAILURE.NotFound })
    expect(saved).toHaveLength(1)
  })
})
