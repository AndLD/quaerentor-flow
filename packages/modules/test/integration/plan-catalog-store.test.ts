import { randomUUID } from 'node:crypto'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { GatewayRefused, type PaymentGateway } from '../../src/billing/application/payment-gateway.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { PrismaCatalogStore } from '../../src/billing/infrastructure/prisma-catalog-store.js'
import { PLANS, planOf } from '../../src/plans/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the catalog of the plans in the store (task 17.2)', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaCatalogStore
  const at = (minute: number): Date => new Date(Date.UTC(2027, 0, 9, 10, minute))
  const ann = randomUUID()
  const gateway: Pick<PaymentGateway, 'makePrice'> = {
    makePrice: ({ priceId }) => Promise.resolve({ gateway: 'test-gateway', gatewayPriceId: `gw-${priceId}` })
  }
  let clock = 1
  const catalog = (made: Pick<PaymentGateway, 'makePrice'> = gateway): PlanCatalog =>
    new PlanCatalog(
      store,
      made,
      { limitsOfPlan: (plan) => Promise.resolve(PLANS[planOf(plan)]) },
      { now: () => at(clock++) },
      randomUUID,
      () => Promise.resolve()
    )

  beforeAll(async () => {
    const test = await createTestDatabase('plan_catalog')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaCatalogStore(database)
    await database.user.create({
      data: { id: ann, email: 'ann@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: at(0) }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('has the plans of the specification from the migration, in order, with the prices of Plus and Pro and none for Free and for the hidden Contact sales', async () => {
    const plans = await store.plans()

    expect(plans.map(({ id, name, position, visible }) => [id, name, position, visible])).toEqual([
      ['free', 'Free', 1, true],
      ['plus', 'Plus', 2, true],
      ['pro', 'Pro', 3, true],
      ['custom', 'Contact sales', 4, false]
    ])
    expect(plans.map(({ prices }) => [prices.month?.amountCents ?? null, prices.year?.amountCents ?? null])).toEqual([
      [null, null],
      [300, 1800],
      [700, 4200],
      [null, null]
    ])
    // A year is half of twelve months
    expect([1800 * 2, 4200 * 2]).toEqual([300 * 12, 700 * 12])
    expect(
      plans
        .flatMap(({ prices }) => [prices.month, prices.year])
        .every((price) => price === null || price.currency === 'USD')
    ).toBe(true)
  })

  it('keeps an old price readable by its id after a new one takes its place, and reads only the new one as the current price', async () => {
    const old = (await store.plans())[1]?.prices.month
    expect(old).toBeTruthy()

    const changed = await catalog().setPrices('plus', { monthCents: 400, yearCents: 1800 }, ann)

    expect(changed.ok && changed.value.prices.month).toMatchObject({ amountCents: 400, atGateway: true })
    const now = (await store.plans())[1]?.prices
    expect(now?.month?.amountCents).toBe(400)
    expect(now?.month?.gateway).toBe('test-gateway')
    expect(now?.year?.id).toBe((await store.plans())[1]?.prices.year?.id)
    const held = await store.priceById(old?.id ?? '')
    expect(held).toMatchObject({ amountCents: 300, period: 'month', planId: 'plus' })
    await expect(store.priceById(randomUUID())).resolves.toBeNull()
    // Two prices of the month are in the table, and exactly one of them is current
    const rows = await database.planPrice.findMany({
      where: { planId: 'plus', period: 'month' },
      orderBy: { createdAt: 'asc' }
    })
    expect(rows.map(({ amountCents, retiredAt }) => [amountCents, retiredAt !== null])).toEqual([
      [300, true],
      [400, false]
    ])
    expect(rows[1]?.createdBy).toBe(ann)
  })

  it('refuses a second current price of a period, and a period or an amount that is no price, by the table itself', async () => {
    const row = { id: randomUUID(), planId: 'pro', period: 'month', amountCents: 800, createdAt: at(30) }

    await expect(database.planPrice.create({ data: row })).rejects.toThrow()
    await expect(
      database.planPrice.create({ data: { ...row, id: randomUUID(), period: 'week', retiredAt: at(31) } })
    ).rejects.toThrow()
    await expect(
      database.planPrice.create({ data: { ...row, id: randomUUID(), amountCents: 0, retiredAt: at(31) } })
    ).rejects.toThrow()
    expect((await store.plans())[2]?.prices.month?.amountCents).toBe(700)
  })

  it('changes nothing when the gateway refuses, and reads the price as not known at a gateway when none is set', async () => {
    const refusing: Pick<PaymentGateway, 'makePrice'> = { makePrice: () => Promise.reject(new GatewayRefused('no')) }

    expect((await catalog(refusing).setPrices('pro', { monthCents: 900, yearCents: 4200 }, ann)).ok).toBe(false)
    expect((await store.plans())[2]?.prices.month?.amountCents).toBe(700)

    const none = await catalog({ makePrice: () => Promise.resolve(null) }).setPrices(
      'pro',
      { monthCents: 800, yearCents: 4200 },
      ann
    )
    expect(none.ok && none.value.prices.month).toMatchObject({ amountCents: 800, atGateway: false })
  })

  it('names, hides and orders the plans, and keeps the order whole', async () => {
    expect(await store.update('pro', { name: 'Professional', visible: false }, at(40))).toBe(true)
    expect(await store.update('gone', { name: 'Gone', visible: true }, at(40))).toBe(false)
    await store.reorder(['pro', 'plus', 'free', 'custom'], at(41))

    const plans = await store.plans()
    expect(plans.map(({ id, position, name, visible }) => [id, position, name, visible])).toEqual([
      ['pro', 1, 'Professional', false],
      ['plus', 2, 'Plus', true],
      ['free', 3, 'Free', true],
      ['custom', 4, 'Contact sales', false]
    ])
    expect((await catalog().listPublic()).plans.map(({ id }) => id)).toEqual(['plus', 'free'])
  })

  it('leaves the price of a plan when an admin’s account is erased: the price stays, with no admin', async () => {
    await database.user.delete({ where: { id: ann } })

    const rows = await database.planPrice.findMany({ where: { planId: 'plus', period: 'month' } })
    expect(rows).toHaveLength(2)
    expect(rows.every(({ createdBy }) => createdBy === null)).toBe(true)
  })
})
