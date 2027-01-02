import { randomUUID } from 'node:crypto'
import { BUYING, PAYMENT_MODE, PERMISSION, PLAN_PERIOD, SUBSCRIPTION_STATE } from '@quaerentor/contracts'
import { EVENT_OUTCOME } from '../../src/billing/application/billing-store.js'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import { GATEWAY_EVENT } from '../../src/billing/application/payment-gateway.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { Subscriptions } from '../../src/billing/application/subscriptions.js'
import { FAKE_GATEWAY, FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { PrismaBillingStore } from '../../src/billing/infrastructure/prisma-billing-store.js'
import { PrismaCatalogStore } from '../../src/billing/infrastructure/prisma-catalog-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PLANS, planOf } from '../../src/plans/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the subscriptions in the store (task 17.3)', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaBillingStore
  let subscriptions: Subscriptions
  let fake: FakePaymentGateway
  let now = new Date('2027-01-10T12:00:00Z')
  const clock = { now: (): Date => now }
  const later = (ms: number): void => {
    now = new Date(now.getTime() + ms)
  }
  const ann = randomUUID()
  const admin = randomUUID()
  const warnings: string[] = []

  async function deliver(delivery: { body: Buffer; headers: Readonly<Record<string, string>> }): Promise<unknown> {
    return subscriptions.handle(await subscriptions.receive(delivery.body, delivery.headers))
  }

  const plan = async (): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id: ann }, select: { plan: true } }))?.plan

  beforeAll(async () => {
    const test = await createTestDatabase('billing_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaBillingStore(database, { gateway: FAKE_GATEWAY, mode: PAYMENT_MODE.Test })
    for (const [id, email] of [
      [ann, 'ann@example.com'],
      [admin, 'admin@example.com']
    ] as const) {
      await database.user.create({ data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now } })
    }
    const catalog = new PlanCatalog(
      new PrismaCatalogStore(database),
      { makePrice: () => Promise.resolve(null) },
      { limitsOfPlan: (id) => Promise.resolve(PLANS[planOf(id)]) },
      clock,
      randomUUID,
      () => Promise.resolve()
    )
    fake = new FakePaymentGateway(clock, 'secret')
      .sell({ planId: 'plus', period: PLAN_PERIOD.Month }, 300)
      .sell({ planId: 'pro', period: PLAN_PERIOD.Month }, 700)
    const tags = { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) }
    subscriptions = new Subscriptions(
      store,
      fake,
      catalog,
      new BuyingSwitch(store, tags, clock, true),
      { mode: PAYMENT_MODE.Test, returnUrl: 'https://quaerentor.test/plans' },
      clock,
      randomUUID,
      { warn: (message) => void warnings.push(message) }
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('has buying closed from the migration, with the permission of the switch in the super-admin role only, after plans.manage', async () => {
    expect(await store.buying()).toEqual({ position: BUYING.Closed, tagId: null, changedAt: null, changedBy: null })
    const roles = await database.role.findMany({ select: { id: true, permissions: true } })
    const holding = roles.filter(({ permissions }) => permissions.includes(PERMISSION.BuyingManage))
    expect(holding.map(({ id }) => id)).toEqual(['00000000-0000-4000-8000-000000000001'])
    const permissions = holding[0]?.permissions ?? []
    expect(permissions.indexOf(PERMISSION.BuyingManage)).toBe(permissions.indexOf(PERMISSION.PlansManage) + 1)
  })

  it('keeps the switch in one row, with its tag, which the deletion of the tag takes away', async () => {
    const tag = await database.userTag.create({
      data: { id: randomUUID(), title: 'Early', titleKey: 'early', colour: 'blue', createdAt: now, updatedAt: now }
    })

    await store.saveBuying(BUYING.Tagged, tag.id, admin, now)
    await store.saveBuying(BUYING.Tagged, tag.id, admin, now)
    expect(await store.buying()).toMatchObject({
      position: BUYING.Tagged,
      tagId: tag.id,
      changedBy: { id: admin, email: 'admin@example.com' }
    })
    await database.userTag.delete({ where: { id: tag.id } })
    expect(await store.buying()).toMatchObject({ position: BUYING.Tagged, tagId: null })
    expect(await database.buyingSwitch.count()).toBe(1)
    await expect(
      database.$executeRaw`insert into buying_switch (id, position, changed_at) values (2, 'closed', now())`
    ).rejects.toThrow()
    await store.saveBuying(BUYING.Everyone, null, admin, now)
  })

  it('confirms no use of a promo code for a checkout that is not the service’s, or that held none', async () => {
    await store.transaction(async (unit) => {
      await unit.confirmPromoUse('not-a-checkout', randomUUID(), PAYMENT_MODE.Live, now)
      await unit.confirmPromoUse(randomUUID(), randomUUID(), PAYMENT_MODE.Live, now)
    })

    expect(await database.promoUse.count()).toBe(0)
  })

  it('takes a checkout, its payment and a renewal, and the user’s plan follows; the mode is kept on each', async () => {
    expect(
      (await subscriptions.startCheckout({ id: ann, email: 'ann@example.com' }, { planId: 'plus', period: 'month' })).ok
    ).toBe(true)
    const checkoutId = fake.checkoutIds()[0] ?? ''

    expect(await deliver(fake.pay(checkoutId))).toBe(EVENT_OUTCOME.Applied)
    expect(await plan()).toBe('plus')
    const id = fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? ''
    later(1000)
    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))

    const [row] = await database.subscription.findMany({ where: { userId: ann } })
    expect(row).toMatchObject({
      planId: 'plus',
      period: 'month',
      state: 'active',
      mode: 'test',
      gateway: 'fake',
      gatewaySubscriptionId: id
    })
    expect(await database.billingCheckout.findUnique({ where: { id: checkoutId } })).toMatchObject({
      mode: 'test',
      userId: ann
    })
    const events = await database.billingEvent.findMany({ orderBy: { occurredAt: 'asc' } })
    expect(events.map(({ kind, mode, outcome }) => [kind, mode, outcome])).toEqual([
      ['paid', 'test', 'applied'],
      ['paid', 'test', 'applied']
    ])
    expect(events.every(({ handledAt, rawBody }) => handledAt !== null && rawBody.startsWith('{'))).toBe(true)
  })

  it('handles an event once when two handlings race for it, and stores a delivery that came again once', async () => {
    const id = (await database.subscription.findFirstOrThrow({ where: { userId: ann } })).gatewaySubscriptionId
    later(1000)
    const delivery = fake.happen(id, GATEWAY_EVENT.PaymentFailed)
    const key = await subscriptions.receive(delivery.body, delivery.headers)
    await subscriptions.receive(delivery.body, delivery.headers)

    const outcomes = await Promise.all([
      subscriptions.handle(key),
      subscriptions.handle(key),
      subscriptions.handle(key)
    ])

    expect(outcomes.filter((outcome) => outcome === EVENT_OUTCOME.Applied)).toHaveLength(1)
    expect(outcomes.filter((outcome) => outcome === null)).toHaveLength(2)
    expect(await database.billingEvent.count({ where: { id: key.id } })).toBe(1)
    expect((await database.subscription.findFirstOrThrow({ where: { userId: ann } })).state).toBe(
      SUBSCRIPTION_STATE.PastDue
    )
    expect(await plan()).toBe('plus')
  })

  it('takes two events of one subscription that race, in the order of their times, whichever is handled first', async () => {
    const id = (await database.subscription.findFirstOrThrow({ where: { userId: ann } })).gatewaySubscriptionId
    later(1000)
    const older = fake.happen(id, GATEWAY_EVENT.Paid)
    later(1000)
    const newer = fake.happen(id, GATEWAY_EVENT.Cancelled)

    await Promise.all([deliver(newer), deliver(older)])

    expect((await database.subscription.findFirstOrThrow({ where: { userId: ann } })).state).toBe(
      SUBSCRIPTION_STATE.Ending
    )
  })

  it('ends the plan on a refund, and an erased account leaves the subscription without its user', async () => {
    const id = (await database.subscription.findFirstOrThrow({ where: { userId: ann } })).gatewaySubscriptionId
    later(1000)

    await deliver(fake.happen(id, GATEWAY_EVENT.Refunded))

    expect(await database.subscription.findFirstOrThrow({ where: { gatewaySubscriptionId: id } })).toMatchObject({
      state: 'ended',
      endReason: 'refund'
    })
    expect(await plan()).toBe('free')
    expect(await store.heldBy(ann)).toEqual([])
    await database.user.delete({ where: { id: ann } })
    expect((await database.subscription.findFirstOrThrow({ where: { gatewaySubscriptionId: id } })).userId).toBeNull()
    expect(await database.billingCheckout.count({ where: { userId: null } })).toBe(1)
  })

  it('finds no buyer for a checkout id that is no id of the service, and keeps an event with no end of the period', async () => {
    const event = (id: string, checkoutId: string): { body: Buffer; headers: Record<string, string> } => {
      const body = Buffer.from(
        JSON.stringify({
          id,
          kind: 'paid',
          occurredAt: now.toISOString(),
          mode: 'test',
          subscription: {
            subscriptionId: `sub_${id}`,
            customerId: null,
            plan: null,
            state: 'active',
            periodEnd: null,
            checkoutId,
            mode: 'test'
          }
        })
      )
      return { body, headers: { 'fake-signature': fake.sign(body) } }
    }

    expect(await deliver(event('odd', 'not-a-uuid'))).toBe(EVENT_OUTCOME.NoBuyer)
    expect(await deliver(event('unknown', randomUUID()))).toBe(EVENT_OUTCOME.NoBuyer)
    expect((await database.billingEvent.findFirstOrThrow({ where: { id: 'odd' } })).outcome).toBe('no-buyer')
  })

  it('refuses a state, a mode or a period that is not one of the service’s, by the table', async () => {
    const price = await database.planPrice.findFirstOrThrow({ where: { planId: 'plus', period: 'month' } })
    const row = {
      id: randomUUID(),
      gateway: 'fake',
      gatewaySubscriptionId: randomUUID(),
      mode: 'test',
      priceId: price.id,
      planId: 'plus',
      period: 'month',
      state: 'active',
      lastEventAt: now,
      startedAt: now
    }

    await expect(database.subscription.create({ data: { ...row, state: 'past_due' } })).rejects.toThrow()
    await expect(database.subscription.create({ data: { ...row, mode: 'sandbox' } })).rejects.toThrow()
    await expect(database.subscription.create({ data: { ...row, period: 'week' } })).rejects.toThrow()
    await database.subscription.create({ data: row })
    await expect(database.subscription.create({ data: { ...row, id: randomUUID() } })).rejects.toThrow()
  })

  it('finds the smaller plans that wait for a period ending soon, and the events no handling took', async () => {
    const price = await database.planPrice.findFirstOrThrow({ where: { planId: 'plus', period: 'month' } })
    const pro = await database.planPrice.findFirstOrThrow({ where: { planId: 'pro', period: 'month' } })
    await database.subscription.create({
      data: {
        id: randomUUID(),
        gateway: 'fake',
        gatewaySubscriptionId: 'sub_waiting',
        mode: 'test',
        priceId: pro.id,
        planId: 'pro',
        period: 'month',
        state: 'active',
        periodEnd: new Date(now.getTime() + 30 * 60_000),
        nextPriceId: price.id,
        lastEventAt: now,
        startedAt: now
      }
    })

    expect(
      (await store.withNextDue(now, new Date(now.getTime() + 60 * 60_000), 10)).map(
        (each) => each.gatewaySubscriptionId
      )
    ).toEqual(['sub_waiting'])
    expect(await store.withNextDue(now, now, 10)).toEqual([])
    expect(
      await store.withNextDue(new Date(now.getTime() + 60 * 60_000), new Date(now.getTime() + 120 * 60_000), 10)
    ).toEqual([])
    expect(await store.unhandledEvents(new Date(now.getTime() + 60_000), 10)).toEqual([])
  })
})
