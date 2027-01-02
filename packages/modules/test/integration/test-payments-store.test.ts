import { randomUUID } from 'node:crypto'
import {
  BUYING,
  PAYMENT_MODE,
  PERMISSION,
  PLAN_PERIOD,
  SUBSCRIPTION_STATE,
  TEST_EVENT,
  TEST_OFFER
} from '@quaerentor/contracts'
import type { Notifier } from '@quaerentor/kernel'
import {
  BillingModule,
  BUYING_SWITCH,
  type BuyingSwitch,
  EventRefused,
  PlanCatalog,
  PlanGrants,
  SUBSCRIPTIONS,
  type Subscriptions,
  TEST_PAYMENTS,
  TEST_SUBSCRIPTIONS,
  type TestPayments,
  Trials
} from '../../src/billing/index.js'
import { FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { PrismaCatalogStore } from '../../src/billing/infrastructure/prisma-catalog-store.js'
import { PrismaPlanGrantStore } from '../../src/billing/infrastructure/prisma-plan-grant-store.js'
import { PrismaTrialStore } from '../../src/billing/infrastructure/prisma-trial-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PLANS, planOf, type UserLimits } from '../../src/plans/index.js'
import { createTestDatabase } from './support/test-database.js'

// The gateway's test store beside its live one (task 17.15), in PostgreSQL, made by the billing module's own factories: a test subscription and a
// live one never mix, an event of one mode is refused by the other's route, each job takes its own events, and a test ends at one press.

describe('the test store beside the live one (task 17.15)', () => {
  let database: Database
  let drop: () => Promise<void>
  let live: Subscriptions
  let test: Subscriptions
  let page: TestPayments
  let liveFake: FakePaymentGateway
  let testFake: FakePaymentGateway
  let catalog: PlanCatalog
  /** What Ada's roles give her. */
  let mayTest: string[] = [PERMISSION.BillingTest]
  let now = new Date('2027-01-19T12:00:00Z')
  const clock = { now: (): Date => now }
  const ada = randomUUID()
  const ann = randomUUID()
  const ADA = { id: ada, email: 'ada@example.com' }

  const providers = Reflect.getMetadata('providers', BillingModule) as {
    provide: symbol
    useFactory: (...services: unknown[]) => unknown
  }[]
  const factory = (token: symbol): ((...services: unknown[]) => unknown) => {
    const found = providers.find(({ provide }) => provide === token)?.useFactory
    if (found === undefined) throw new Error('no such provider')
    return found
  }

  async function deliver(
    subscriptions: Subscriptions,
    delivery: { body: Buffer; headers: Readonly<Record<string, string>> }
  ): Promise<unknown> {
    return subscriptions.handle(await subscriptions.receive(delivery.body, delivery.headers))
  }

  const plan = async (userId: string): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id: userId }, select: { plan: true } }))?.plan

  /** A user pays the newest checkout of a store's fake. */
  const pay = (subscriptions: Subscriptions, fake: FakePaymentGateway): Promise<unknown> =>
    deliver(subscriptions, fake.pay(fake.checkoutIds().at(-1) ?? ''))

  beforeAll(async () => {
    const made = await createTestDatabase('test_payments')
    drop = made.drop
    await migrateDatabase(made.url)
    database = createDatabase(made.url)
    for (const [id, email] of [
      [ada, 'ada@example.com'],
      [ann, 'ann@example.com']
    ] as const) {
      await database.user.create({ data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now } })
    }
    await database.buyingSwitch.create({ data: { position: BUYING.Everyone, changedAt: now } })
    catalog = new PlanCatalog(
      new PrismaCatalogStore(database),
      { makePrice: () => Promise.resolve(null) },
      { limitsOfPlan: (id) => Promise.resolve(PLANS[planOf(id)]) },
      clock,
      randomUUID,
      () => Promise.resolve()
    )
    liveFake = new FakePaymentGateway(clock, 'live-secret', PAYMENT_MODE.Live)
    testFake = new FakePaymentGateway(clock, 'test-secret', PAYMENT_MODE.Test, undefined, 'fake-test')
    for (const fake of [liveFake, testFake]) {
      fake
        .sell({ planId: 'plus', period: PLAN_PERIOD.Month }, 300)
        .sell({ planId: 'pro', period: PLAN_PERIOD.Month }, 700)
        .sell({ planId: 'pro', period: PLAN_PERIOD.Year }, 4200)
    }
    const tags = { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) }
    const buying = factory(BUYING_SWITCH)(database, tags, clock, liveFake) as BuyingSwitch
    const settings = {
      returnUrl: 'https://quaerentor.test/plans?checkout=done',
      testReturnUrl: 'https://quaerentor.test/admin/test-payments?checkout=done'
    }
    live = factory(SUBSCRIPTIONS)(database, liveFake, catalog, buying, settings, clock) as Subscriptions
    test = factory(TEST_SUBSCRIPTIONS)(database, testFake, catalog, settings, clock) as Subscriptions
    const trials = new Trials(
      new PrismaTrialStore(database),
      buying,
      { tell: () => Promise.resolve() } as unknown as Notifier,
      () => Promise.resolve(),
      clock,
      randomUUID
    )
    const limits = { limitsOfPlan: (id: string) => Promise.resolve(PLANS[planOf(id)]) } as unknown as UserLimits
    const access = { permissionsOf: (userId: string) => Promise.resolve(userId === ada ? mayTest : []) }
    page = factory(TEST_PAYMENTS)(database, testFake, test, trials, catalog, limits, access) as TestPayments
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('puts billing.test in the super-admin role alone, after promos.manage', async () => {
    const roles = await database.role.findMany({ select: { id: true, permissions: true } })
    const holding = roles.filter(({ permissions }) => permissions.includes(PERMISSION.BillingTest))

    expect(holding.map(({ id }) => id)).toEqual(['00000000-0000-4000-8000-000000000001'])
    const permissions = holding[0]?.permissions ?? []
    expect(permissions.indexOf(PERMISSION.BillingTest)).toBe(permissions.indexOf(PERMISSION.PromosManage) + 1)
  })

  it('shows an admin with no test yet no event, and counts none of theirs among those who hold a test', async () => {
    const view = await page.view(ada)

    expect(view).toMatchObject({ events: [], subscription: null, trialEndsAt: null, plan: 'free' })
    expect(await page.endWithoutPermission()).toBe(0)
  })

  it('keeps a test subscription and a live one apart: each store sees its own, and the plan is the bigger of both', async () => {
    expect((await page.checkout(ADA, { planId: 'pro', period: PLAN_PERIOD.Month, offer: null })).ok).toBe(true)
    await pay(test, testFake)
    expect(await plan(ada)).toBe('pro')

    // The live store knows no subscription of Ada's, so she may buy there, and a user's page never shows her test
    expect((await live.mine(ada)).subscription).toBeNull()
    expect((await live.startCheckout(ADA, { planId: 'plus', period: PLAN_PERIOD.Month })).ok).toBe(true)
    await pay(live, liveFake)

    expect((await live.mine(ada)).subscription).toMatchObject({ planId: 'plus', mode: PAYMENT_MODE.Live })
    expect((await test.mine(ada)).subscription).toMatchObject({ planId: 'pro', mode: PAYMENT_MODE.Test })
    expect(await plan(ada)).toBe('pro')
    const rows = await database.subscription.findMany({ where: { userId: ada }, orderBy: { gateway: 'asc' } })
    expect(rows.map(({ gateway, mode, planId }) => [gateway, mode, planId])).toEqual([
      ['fake', 'live', 'plus'],
      ['fake-test', 'test', 'pro']
    ])
    const checkouts = await database.billingCheckout.findMany({ where: { userId: ada }, orderBy: { gateway: 'asc' } })
    expect(checkouts.map(({ gateway, mode }) => [gateway, mode])).toEqual([
      ['fake', 'live'],
      ['fake-test', 'test']
    ])
  })

  it('counts a test subscription as no payment, and a plan given holds no test back', async () => {
    const grants = new PlanGrants(new PrismaPlanGrantStore(database), catalog, clock, randomUUID)
    const ANN = { id: ann, email: 'ann@example.com' }

    const given = await grants.give(ann, { planId: 'pro', endsAt: null }, ada)
    expect(given.ok).toBe(true)
    // A test pays nothing: it is bought over a plan given, and a plan is given again over it
    expect((await page.checkout(ANN, { planId: 'pro', period: PLAN_PERIOD.Month, offer: null })).ok).toBe(true)
    await pay(test, testFake)
    const again = await grants.give(ann, { planId: 'pro', endsAt: null }, ada)
    expect(again.ok).toBe(true)

    if (again.ok && again.value.inForce !== null) await grants.takeBack(ann, again.value.inForce.id)
    await page.end(ann)
    expect(await plan(ann)).toBe('free')
  })

  it('shows the page with the plan Ada is back on, the limits lower there, and her events alone with nothing personal', async () => {
    await live.startCheckout({ id: ann, email: 'ann@example.com' }, { planId: 'pro', period: PLAN_PERIOD.Month })
    await pay(live, liveFake)

    const view = await page.view(ada)

    expect(view).toMatchObject({ store: true, plan: 'pro', planAfterTest: 'plus' })
    expect(view.lowerAfterTest.length).toBeGreaterThan(0)
    expect(view.subscription).toMatchObject({ planId: 'pro', mode: PAYMENT_MODE.Test, testOffer: null })
    expect(view.events.map(({ kind, outcome, madeHere }) => [kind, outcome, madeHere])).toEqual([
      ['paid', 'applied', false]
    ])
    expect(JSON.stringify(view.events)).not.toContain('@example.com')
    expect(view.offers.some(({ offer }) => offer === TEST_OFFER.Daily)).toBe(true)
  })

  it('refuses at each route an event of the other mode, by its secret or by its mode, and stores nothing', async () => {
    const before = await database.billingEvent.count()
    const liveSubscription = liveFake.subscriptionOfCheckout(liveFake.checkoutIds()[0] ?? '')?.subscriptionId ?? ''
    const testSubscription = testFake.subscriptionOfCheckout(testFake.checkoutIds()[0] ?? '')?.subscriptionId ?? ''

    // Signed with the live secret at the test route, and with the test secret at the live one
    await expect(deliver(test, liveFake.happen(liveSubscription, 'paid'))).rejects.toBeInstanceOf(EventRefused)
    await expect(deliver(live, testFake.happen(testSubscription, 'paid'))).rejects.toBeInstanceOf(EventRefused)
    // Signed with the test secret, but a live event: the test route refuses it as well
    const forged = new FakePaymentGateway(clock, 'test-secret', PAYMENT_MODE.Live).sell(
      { planId: 'pro', period: PLAN_PERIOD.Month },
      700
    )
    await forged.startCheckout({
      checkoutId: randomUUID(),
      planId: 'pro',
      period: PLAN_PERIOD.Month,
      amountCents: 700,
      currency: 'USD',
      email: null,
      returnUrl: 'https://quaerentor.test/plans',
      testOffer: null
    })
    await expect(deliver(test, forged.pay(forged.checkoutIds()[0] ?? ''))).rejects.toBeInstanceOf(EventRefused)

    expect(await database.billingEvent.count()).toBe(before)
  })

  it('lets each store’s job take its own events alone', async () => {
    const testSubscription = testFake.subscriptionOfCheckout(testFake.checkoutIds()[0] ?? '')?.subscriptionId ?? ''
    const delivery = testFake.happen(testSubscription, 'paymentFailed')
    const key = await test.receive(delivery.body, delivery.headers)
    now = new Date(now.getTime() + 5 * 60_000)

    await live.settle()
    expect((await database.billingEvent.findUnique({ where: { gateway_id: key } }))?.handledAt).toBeNull()
    await test.settle()
    expect((await database.billingEvent.findUnique({ where: { gateway_id: key } }))?.outcome).toBe('applied')
    expect((await test.mine(ada)).subscription?.state).toBe(SUBSCRIPTION_STATE.PastDue)
    expect((await live.mine(ada)).subscription?.state).toBe(SUBSCRIPTION_STATE.Active)
  })

  it('sends a renewal made here through the handling of a webhook, marked so on the page', async () => {
    const sent = await page.sendEvent(ada, TEST_EVENT.Renewal)

    expect(sent.ok && sent.value.subscription?.state).toBe(SUBSCRIPTION_STATE.Active)
    expect(sent.ok && sent.value.events[0]).toMatchObject({ kind: 'paid', madeHere: true, outcome: 'applied' })
  })

  it('ends the test subscription and the test trial at one press, and Ada is back on her live plan', async () => {
    expect((await page.startTrial(ada)).ok).toBe(true)

    const view = await page.end(ada)

    expect(view.subscription).toBeNull()
    expect(view.trialEndsAt).toBeNull()
    expect(await plan(ada)).toBe('plus')
    expect((await live.mine(ada)).subscription).toMatchObject({ planId: 'plus', state: SUBSCRIPTION_STATE.Active })
    expect(await database.subscription.findFirst({ where: { userId: ada, mode: 'test' } })).toMatchObject({
      state: 'ended',
      endReason: 'test-ended'
    })
    expect(await database.trial.count({ where: { userId: ada, kind: 'real' } })).toBe(0)
  })

  it('ends the test subscriptions with an account that is deleted, as the live ones', async () => {
    await page.checkout(ADA, { planId: 'plus', period: PLAN_PERIOD.Month, offer: TEST_OFFER.Daily })
    await pay(test, testFake)
    expect((await test.mine(ada)).subscription).not.toBeNull()

    await live.endForDeletion(ada)
    await test.endForDeletion(ada)

    expect((await test.mine(ada)).subscription).toBeNull()
    expect((await live.mine(ada)).subscription).toBeNull()
    expect(await plan(ada)).toBe('free')
  })

  it('ends, by the job, the test subscription and test trial of an admin whose billing.test was taken away', async () => {
    await page.checkout(ADA, { planId: 'pro', period: PLAN_PERIOD.Month, offer: null })
    await pay(test, testFake)
    expect((await page.startTrial(ada)).ok).toBe(true)
    expect(await page.endWithoutPermission()).toBe(0)

    mayTest = []
    expect(await page.endWithoutPermission()).toBe(1)

    expect((await test.mine(ada)).subscription).toBeNull()
    expect(await database.trial.count({ where: { userId: ada, kind: 'test', endedAt: null } })).toBe(0)
    expect(await plan(ada)).toBe('free')
    expect(await page.endWithoutPermission()).toBe(0)
  })
})
