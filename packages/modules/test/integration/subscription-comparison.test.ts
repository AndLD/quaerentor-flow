import { randomUUID } from 'node:crypto'
import { BUYING, PAYMENT_MODE, PLAN_PERIOD, SUBSCRIPTION_STATE } from '@quaerentor/contracts'
import { type Notice, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import { CANCEL_WHEN, GATEWAY_EVENT } from '../../src/billing/application/payment-gateway.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { SubscriptionComparison } from '../../src/billing/application/subscription-comparison.js'
import { Subscriptions } from '../../src/billing/application/subscriptions.js'
import { FAKE_GATEWAY, FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { PrismaBillingStore } from '../../src/billing/infrastructure/prisma-billing-store.js'
import { PrismaCatalogStore } from '../../src/billing/infrastructure/prisma-catalog-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PLANS, planOf } from '../../src/plans/index.js'
import { createTestDatabase } from './support/test-database.js'

const DAY_MS = 24 * 60 * 60 * 1000

describe('the daily comparison with the gateway, in the store (task 17.12)', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaBillingStore
  let subscriptions: Subscriptions
  let comparison: SubscriptionComparison
  let fake: FakePaymentGateway
  let now = new Date('2027-01-10T12:00:00Z')
  const clock = { now: (): Date => now }
  const later = (ms: number): void => {
    now = new Date(now.getTime() + ms)
  }
  const told: Notice[] = []
  const warnings: string[] = []
  const admin = randomUUID()

  /** A user who pays for a plan at the gateway, whose payment's webhook reaches the service. */
  async function payer(planId = 'plus'): Promise<{ userId: string; gatewayId: string }> {
    const userId = randomUUID()
    await database.user.create({
      data: { id: userId, email: `${userId}@example.com`, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now }
    })
    const started = await subscriptions.startCheckout(
      { id: userId, email: `${userId}@example.com` },
      { planId, period: PLAN_PERIOD.Month }
    )
    if (!started.ok) throw new Error(started.error)
    const checkoutId = fake.checkoutIds().at(-1) ?? ''
    const { body, headers } = fake.pay(checkoutId)
    await subscriptions.handle(await subscriptions.receive(body, headers))
    return { userId, gatewayId: fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? '' }
  }

  const rowOf = (userId: string): Promise<{ state: string; periodEnd: Date | null; planId: string }> =>
    database.subscription.findFirstOrThrow({
      where: { userId },
      select: { state: true, periodEnd: true, planId: true }
    })
  const planOfUser = async (userId: string): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id: userId }, select: { plan: true } }))?.plan

  beforeAll(async () => {
    const test = await createTestDatabase('subscription_comparison')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaBillingStore(database, { gateway: FAKE_GATEWAY, mode: PAYMENT_MODE.Test })
    await database.user.create({
      data: { id: admin, email: 'admin@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: now }
    })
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
    const warn = (message: string): void => void warnings.push(message)
    subscriptions = new Subscriptions(
      store,
      fake,
      catalog,
      new BuyingSwitch(store, tags, clock, true),
      { mode: PAYMENT_MODE.Test, returnUrl: 'https://quaerentor.test/plans' },
      clock,
      randomUUID,
      { warn }
    )
    comparison = new SubscriptionComparison(
      store,
      fake,
      subscriptions,
      {
        tellAdmins: (notice) => {
          told.push(notice)
          return Promise.resolve()
        }
      },
      clock,
      { warn }
    )
    await store.saveBuying(BUYING.Everyone, null, admin, now)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    told.length = 0
  })

  it('brings a renewal, a cancellation and an end whose webhooks never came to the gateway’s state, by the handlers of a webhook', async () => {
    const renewed = await payer()
    const cancelled = await payer()
    const ended = await payer('pro')
    const before = await rowOf(renewed.userId)
    later(1000)
    fake.happen(renewed.gatewayId, GATEWAY_EVENT.Paid)
    fake.happen(cancelled.gatewayId, GATEWAY_EVENT.Cancelled)
    // A refund at the gateway ends the subscription there at once, and its webhook is lost
    await fake.cancel(ended.gatewayId, CANCEL_WHEN.Now)

    const report = await comparison.compareAll()

    expect(report).toMatchObject({ checked: 3, repaired: 3, serviceOnly: 0, gatewayOnly: 0, unreached: 0 })
    expect((await rowOf(renewed.userId)).periodEnd?.getTime()).toBe((before.periodEnd?.getTime() ?? 0) + 30 * DAY_MS)
    expect(await rowOf(cancelled.userId)).toMatchObject({ state: SUBSCRIPTION_STATE.Ending })
    expect(await planOfUser(cancelled.userId)).toBe('plus')
    expect(await rowOf(ended.userId)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended })
    expect(await planOfUser(ended.userId)).toBe('free')
    expect(told).toEqual([
      { kind: NOTIFICATION_KIND.SubscriptionsRepaired, params: { repaired: 3, serviceOnly: 0, gatewayOnly: 0 } }
    ])
    // Each repair is an event of the store, taken once, and says that a reading made it
    const events = await database.billingEvent.findMany({ where: { gatewayKind: 'comparison' } })
    expect(events).toHaveLength(3)
    expect(events.every(({ handledAt, outcome }) => handledAt !== null && outcome === 'applied')).toBe(true)
  })

  it('changes nothing in a second pass, and the late webhook of a repaired change changes nothing twice', async () => {
    const { userId, gatewayId } = await payer()
    later(1000)
    const late = fake.happen(gatewayId, GATEWAY_EVENT.Paid)
    later(1000)
    await comparison.compareAll()
    const repaired = await rowOf(userId)
    const events = await database.billingEvent.count()
    told.length = 0
    later(1000)

    const second = await comparison.compareAll()

    expect(second?.repaired).toBe(0)
    expect(await database.billingEvent.count()).toBe(events)
    expect(told).toEqual([])
    expect(await subscriptions.handle(await subscriptions.receive(late.body, late.headers))).toBe('older')
    expect(await rowOf(userId)).toEqual(repaired)
  })

  it('tells a subscription known to one side only and changes nothing', async () => {
    const { userId } = await payer()
    // The service holds one that the gateway has never heard of ...
    await database.subscription.updateMany({
      where: { userId },
      data: { gatewaySubscriptionId: 'sub_the_gateway_lost' }
    })
    // ... and the gateway holds one that the service never made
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
    const kept = await database.subscription.findMany({ orderBy: { id: 'asc' } })
    later(1000)

    const report = await comparison.compareAll()

    // The subscription that was renamed is, for the gateway, its own and unknown to the service: one side only as well
    expect(report).toMatchObject({ repaired: 0, serviceOnly: 1 })
    expect(report?.gatewayOnly).toBeGreaterThanOrEqual(2)
    expect(await database.subscription.findMany({ orderBy: { id: 'asc' } })).toEqual(kept)
    expect(told).toHaveLength(1)
    expect(await planOfUser(userId)).toBe('plus')
    // Left ended, so that the tests that follow do not meet it
    await database.subscription.updateMany({
      where: { userId },
      data: { state: SUBSCRIPTION_STATE.Ended, endedAt: now, endReason: 'gateway' }
    })
  })

  it('changes no plan while the gateway does not answer, and the next pass repairs it', async () => {
    const { userId, gatewayId } = await payer()
    later(1000)
    await fake.cancel(gatewayId, CANCEL_WHEN.Now)
    fake.refuseWith('the gateway is down')

    const down = await comparison.compareAll()

    expect(down?.repaired).toBe(0)
    expect(down?.unreached).toBeGreaterThanOrEqual(1)
    expect(await rowOf(userId)).toMatchObject({ state: SUBSCRIPTION_STATE.Active })
    expect(await planOfUser(userId)).toBe('plus')
    expect(told).toEqual([])

    fake.refuseWith(null)
    later(1000)
    await comparison.compareAll()
    expect(await rowOf(userId)).toMatchObject({ state: SUBSCRIPTION_STATE.Ended })
    expect(await planOfUser(userId)).toBe('free')
  })

  it('ends a subscription whose refund webhook never came, cancels it at the gateway, and a second pass changes nothing', async () => {
    const { userId, gatewayId } = await payer('pro')
    later(1000)
    fake.happen(gatewayId, GATEWAY_EVENT.Refunded)

    const report = await comparison.compareAll()

    expect(report?.repaired).toBe(1)
    expect(await database.subscription.findFirstOrThrow({ where: { userId } })).toMatchObject({
      state: SUBSCRIPTION_STATE.Ended,
      endReason: 'refund'
    })
    expect(await planOfUser(userId)).toBe('free')
    expect((await fake.readSubscription(gatewayId))?.state).toBe(SUBSCRIPTION_STATE.Ended)
    const kept = await database.subscription.findFirstOrThrow({ where: { userId } })
    const events = await database.billingEvent.count()
    later(1000)

    expect((await comparison.compareAll())?.repaired).toBe(0)
    expect(await database.subscription.findFirstOrThrow({ where: { userId } })).toEqual(kept)
    expect(await database.billingEvent.count()).toBe(events)
  })

  it('reads the subscriptions of a gateway in a mode page by page, in the order of their ids', async () => {
    const all = await store.heldAt('fake', 'test', null, 1000)
    const first = await store.heldAt('fake', 'test', null, 2)

    expect(first.map(({ id }) => id)).toEqual(all.slice(0, 2).map(({ id }) => id))
    expect((await store.heldAt('fake', 'test', first.at(-1)?.id ?? null, 1000)).map(({ id }) => id)).toEqual(
      all.slice(2).map(({ id }) => id)
    )
    expect(await store.heldAt('fake', 'live', null, 10)).toEqual([])
    expect(await store.heldAt('creem', 'test', null, 10)).toEqual([])
    expect((await store.gatewayIdsOf('fake', 'test')).length).toBeGreaterThanOrEqual(all.length)
  })
})
