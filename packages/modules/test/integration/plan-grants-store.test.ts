import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PAYMENT_MODE, PLAN_PERIOD } from '@quaerentor/contracts'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import { GATEWAY_EVENT } from '../../src/billing/application/payment-gateway.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { GRANT_END, GRANT_FAILURE, PlanGrants } from '../../src/billing/application/plan-grants.js'
import { BILLING_REFUSAL, Subscriptions } from '../../src/billing/application/subscriptions.js'
import { FAKE_GATEWAY, FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { followPlan } from '../../src/billing/infrastructure/plan-sources.js'
import { PrismaBillingStore } from '../../src/billing/infrastructure/prisma-billing-store.js'
import { PrismaCatalogStore } from '../../src/billing/infrastructure/prisma-catalog-store.js'
import { PrismaPlanGrantStore } from '../../src/billing/infrastructure/prisma-plan-grant-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUserLimits, PLANS, planOf } from '../../src/plans/index.js'
import { createTestDatabase } from './support/test-database.js'

const DAY_MS = 24 * 60 * 60 * 1000

describe('the free subscription in the store (task 17.6)', () => {
  let database: Database
  let drop: () => Promise<void>
  let grants: PlanGrants
  let subscriptions: Subscriptions
  let fake: FakePaymentGateway
  let now = new Date('2027-01-10T12:00:00Z')
  const clock = { now: (): Date => now }
  const later = (ms: number): void => {
    now = new Date(now.getTime() + ms)
  }
  const admin = randomUUID()

  const plan = async (id: string): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id }, select: { plan: true } }))?.plan
  const user = async (): Promise<{ id: string; email: string }> => {
    const id = randomUUID()
    const email = `${id}@example.com`
    await database.user.create({ data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now } })
    return { id, email }
  }
  const deliver = async (delivery: { body: Buffer; headers: Readonly<Record<string, string>> }): Promise<unknown> =>
    subscriptions.handle(await subscriptions.receive(delivery.body, delivery.headers))
  /** The user buys a plan and pays it; the id of the subscription at the gateway. */
  async function buy(buyer: { id: string; email: string }, planId: string): Promise<string> {
    const checkout = await subscriptions.startCheckout(buyer, { planId, period: PLAN_PERIOD.Month })
    if (!checkout.ok) throw new Error(checkout.error)
    const checkoutId = fake.checkoutIds().at(-1) ?? ''
    await deliver(fake.pay(checkoutId))
    return fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? ''
  }

  beforeAll(async () => {
    const test = await createTestDatabase('plan_grants')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await database.user.create({
      data: { id: admin, email: 'admin@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: now }
    })
    await database.buyingSwitch.create({ data: { position: 'everyone', changedAt: now } })
    const catalog = new PlanCatalog(
      new PrismaCatalogStore(database),
      { makePrice: () => Promise.resolve(null) },
      { limitsOfPlan: (id) => Promise.resolve(PLANS[planOf(id)]) },
      clock,
      randomUUID,
      () => Promise.resolve()
    )
    fake = new FakePaymentGateway(clock, 'secret', PAYMENT_MODE.Live)
      .sell({ planId: 'plus', period: PLAN_PERIOD.Month }, 300)
      .sell({ planId: 'pro', period: PLAN_PERIOD.Month }, 700)
    const store = new PrismaBillingStore(database, { gateway: FAKE_GATEWAY, mode: PAYMENT_MODE.Live })
    const tags = { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) }
    subscriptions = new Subscriptions(
      store,
      fake,
      catalog,
      new BuyingSwitch(store, tags, clock, true),
      { mode: PAYMENT_MODE.Live, returnUrl: 'https://quaerentor.test/plans' },
      clock,
      randomUUID,
      { warn: () => undefined }
    )
    grants = new PlanGrants(new PrismaPlanGrantStore(database), catalog, clock, randomUUID)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('gives the limits of the plan while it lasts, and the limits of Free after its end, ended by the job with nobody looking', async () => {
    const ann = await user()
    const limits = createUserLimits(database, clock)
    expect((await limits.limitsOf(ann.id)).bots).toBe(PLANS.free.bots)

    const end = new Date(now.getTime() + 3 * DAY_MS)
    expect((await grants.give(ann.id, { planId: 'pro', endsAt: end }, admin)).ok).toBe(true)
    expect(await plan(ann.id)).toBe('pro')
    expect((await limits.limitsOf(ann.id)).bots).toBe(PLANS.pro.bots)

    later(2 * DAY_MS)
    expect(await grants.endOverdue()).toBe(0)
    expect((await limits.limitsOf(ann.id)).bots).toBe(PLANS.pro.bots)
    later(2 * DAY_MS)
    expect(await grants.endOverdue()).toBe(1)

    expect(await plan(ann.id)).toBe('free')
    expect((await limits.limitsOf(ann.id)).bots).toBe(PLANS.free.bots)
    const row = await database.planGrant.findFirstOrThrow({ where: { userId: ann.id } })
    expect(row).toMatchObject({ planId: 'pro', endReason: GRANT_END.Expired, givenBy: admin })
    expect(row.endedAt?.getTime()).toBe(now.getTime())
  })

  it('keeps what an admin gave over the events of a subscription, and gives way to what is left when it is taken back', async () => {
    const ann = await user()
    const subscriptionId = await buy(ann, 'plus')
    expect(await plan(ann.id)).toBe('plus')

    const given = await grants.give(ann.id, { planId: 'pro', endsAt: null }, admin)
    expect(await plan(ann.id)).toBe('pro')
    later(1000)
    await deliver(fake.happen(subscriptionId, GATEWAY_EVENT.Paid))
    later(1000)
    await deliver(fake.happen(subscriptionId, GATEWAY_EVENT.PaymentFailed))
    expect(await plan(ann.id)).toBe('pro')

    const id = given.ok ? (given.value.inForce?.id ?? '') : ''
    const taken = await grants.takeBack(ann.id, id)
    expect(taken).toMatchObject({ ok: true, value: { plan: 'plus', inForce: null } })
    expect(await plan(ann.id)).toBe('plus')
    later(1000)
    await deliver(fake.happen(subscriptionId, GATEWAY_EVENT.Ended))
    expect(await plan(ann.id)).toBe('free')
  })

  it('is no subscription and no payment: no row of subscriptions, no call of the gateway', async () => {
    const ann = await user()
    const calls = fake.calls.length

    await grants.give(ann.id, { planId: 'plus', endsAt: null }, admin)

    expect(await database.subscription.count({ where: { userId: ann.id } })).toBe(0)
    expect((await subscriptions.mine(ann.id)).subscription).toBeNull()
    expect(fake.calls).toHaveLength(calls)
  })

  it('is not charged for what is free, and pays for a bigger plan only, which stays when the gift ends', async () => {
    const ann = await user()
    await grants.give(ann.id, { planId: 'plus', endsAt: new Date(now.getTime() + DAY_MS) }, admin)

    expect(await subscriptions.startCheckout(ann, { planId: 'plus', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.PlanGiven
    })
    await buy(ann, 'pro')
    later(2 * DAY_MS)
    await grants.endOverdue()

    expect(await plan(ann.id)).toBe('pro')
  })

  it('refuses a gift to a user who pays for as much, and gives nothing for a user or a plan that is not there', async () => {
    const ann = await user()
    await buy(ann, 'pro')

    expect(await grants.give(ann.id, { planId: 'plus', endsAt: null }, admin)).toEqual({
      ok: false,
      error: GRANT_FAILURE.AlreadyPaying
    })
    expect(await grants.give(ann.id, { planId: 'custom', endsAt: null }, admin)).toEqual({
      ok: false,
      error: GRANT_FAILURE.AlreadyPaying
    })
    expect(await grants.give(randomUUID(), { planId: 'plus', endsAt: null }, admin)).toEqual({
      ok: false,
      error: GRANT_FAILURE.NoSuchUser
    })
    expect(await grants.give(ann.id, { planId: 'gold', endsAt: null }, admin)).toEqual({
      ok: false,
      error: GRANT_FAILURE.NoSuchPlan
    })
    expect(await database.planGrant.count({ where: { userId: ann.id } })).toBe(0)
    expect(await plan(ann.id)).toBe('pro')
  })

  it('holds one gift in force for a user: a second one replaces the first, and the table refuses two at once', async () => {
    const ann = await user()
    await grants.give(ann.id, { planId: 'pro', endsAt: null }, admin)
    await grants.give(ann.id, { planId: 'plus', endsAt: null }, admin)

    const rows = await database.planGrant.findMany({ where: { userId: ann.id }, orderBy: { planId: 'asc' } })
    expect(rows.map(({ planId, endReason }) => [planId, endReason])).toEqual([
      ['plus', null],
      ['pro', GRANT_END.Replaced]
    ])
    expect(await plan(ann.id)).toBe('plus')
    await expect(
      database.planGrant.create({ data: { id: randomUUID(), userId: ann.id, planId: 'pro', startsAt: now } })
    ).rejects.toThrow()
  })

  it('holds the checks of the table: an end after the start, and a reason with an end', async () => {
    const ann = await user()
    const base = { userId: ann.id, planId: 'pro', startsAt: now }

    await expect(
      database.planGrant.create({ data: { id: randomUUID(), ...base, endsAt: new Date(now.getTime() - 1) } })
    ).rejects.toThrow()
    await expect(
      database.planGrant.create({ data: { id: randomUUID(), ...base, endedAt: now, endReason: 'gone' } })
    ).rejects.toThrow()
    await expect(
      database.planGrant.create({ data: { id: randomUUID(), ...base, endReason: GRANT_END.Expired } })
    ).rejects.toThrow()
  })

  it('goes with the user when the account is erased, and the gift of a deleted admin stays with no name', async () => {
    const ann = await user()
    const other = await user()
    await grants.give(ann.id, { planId: 'pro', endsAt: null }, other.id)

    await database.user.delete({ where: { id: other.id } })
    expect((await database.planGrant.findFirstOrThrow({ where: { userId: ann.id } })).givenBy).toBeNull()
    await database.user.delete({ where: { id: ann.id } })

    expect(await database.planGrant.count({ where: { userId: ann.id } })).toBe(0)
  })

  it('writes the plan by one rule whatever calls it: two changes at once leave the plan of what is held', async () => {
    const ann = await user()
    await grants.give(ann.id, { planId: 'plus', endsAt: null }, admin)

    await Promise.all([
      database.$transaction((transaction) => followPlan(transaction, ann.id, now)),
      database.$transaction((transaction) => followPlan(transaction, ann.id, now)),
      grants.give(ann.id, { planId: 'pro', endsAt: null }, admin)
    ])

    expect(await plan(ann.id)).toBe('pro')
  })

  it('reads the end at the time of the rule itself: a gift whose end came is not held even before the job ended it', async () => {
    const ann = await user()
    await grants.give(ann.id, { planId: 'pro', endsAt: new Date(now.getTime() + DAY_MS) }, admin)
    later(2 * DAY_MS)

    expect(await database.$transaction((transaction) => followPlan(transaction, ann.id, now))).toBe('free')
    expect(await grants.endOverdue()).toBe(1)
  })

  it('tells a user that is not there and a gift that is not in force, whatever is asked', async () => {
    const ann = await user()

    expect(await grants.of(randomUUID())).toEqual({ ok: false, error: GRANT_FAILURE.NoSuchUser })
    expect(await grants.takeBack(randomUUID(), randomUUID())).toEqual({ ok: false, error: GRANT_FAILURE.NoSuchUser })
    expect(await grants.takeBack(ann.id, randomUUID())).toEqual({ ok: false, error: GRANT_FAILURE.NoGrant })
    expect(await grants.of(ann.id)).toEqual({ ok: true, value: { plan: 'free', inForce: null, history: [] } })
  })

  it('turns a plan written by hand before it into a gift with no end, for a user who holds no subscription only', async () => {
    const byHand = await user()
    const paying = await user()
    await buy(paying, 'plus')
    const free = await user()
    // The records of the other tests are put back to what 17.10 left: no gift, Free for those who hold nothing
    await database.planGrant.deleteMany()
    await database.user.updateMany({ where: { id: { notIn: [paying.id] } }, data: { plan: 'free' } })
    await database.user.update({ where: { id: byHand.id }, data: { plan: 'custom' } })
    // The statement of the migration, run on the records that 17.10 left
    const migration = readFileSync(
      new URL('../../prisma/migrations/20270112120000_plan_grants/migration.sql', import.meta.url),
      'utf8'
    )
    await database.$executeRawUnsafe(migration.slice(migration.indexOf('INSERT INTO "plan_grants"')))

    const rows = await database.planGrant.findMany({ where: { userId: { in: [byHand.id, paying.id, free.id] } } })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ userId: byHand.id, planId: 'custom', endsAt: null, givenBy: null, endedAt: null })
    // And the plan a user holds by it is the one they had
    expect(await database.$transaction((transaction) => followPlan(transaction, byHand.id, now))).toBe('custom')
  })
})
