import { randomUUID } from 'node:crypto'
import {
  BUYING,
  PAYMENT_MODE,
  PERMISSION,
  PLAN_PERIOD,
  PROMO_KIND,
  PROMO_SPAN,
  type CreatePromoCode
} from '@quaerentor/contracts'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { PromoCodes } from '../../src/billing/application/promo-codes.js'
import { PROMO_HOLD_GRACE_MS, PROMO_RESERVATION_MS } from '../../src/billing/application/promo-rules.js'
import { BILLING_REFUSAL, Subscriptions } from '../../src/billing/application/subscriptions.js'
import { FAKE_GATEWAY, FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { PrismaBillingStore } from '../../src/billing/infrastructure/prisma-billing-store.js'
import { PrismaCatalogStore } from '../../src/billing/infrastructure/prisma-catalog-store.js'
import { PrismaPromoStore } from '../../src/billing/infrastructure/prisma-promo-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PLANS, planOf } from '../../src/plans/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the promo codes in the store (task 17.5)', () => {
  let database: Database
  let drop: () => Promise<void>
  let promos: PromoCodes
  let subscriptions: Subscriptions
  let fake: FakePaymentGateway
  let now = new Date('2027-01-10T12:00:00Z')
  const clock = { now: (): Date => now }
  const admin = randomUUID()
  const people: { id: string; email: string }[] = []

  const codeOf = (change: Partial<CreatePromoCode> = {}): CreatePromoCode => ({
    code: 'SPRING',
    kind: PROMO_KIND.Percent,
    value: 50,
    span: PROMO_SPAN.First,
    payments: null,
    expiresAt: null,
    maxUses: null,
    note: '',
    ...change
  })

  async function person(): Promise<{ id: string; email: string }> {
    const id = randomUUID()
    const email = `user${String(people.length)}@example.com`
    await database.user.create({ data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now } })
    people.push({ id, email })
    return { id, email }
  }

  const checkout = (user: { id: string; email: string }, code?: string): ReturnType<Subscriptions['startCheckout']> =>
    subscriptions.startCheckout(user, { planId: 'plus', period: PLAN_PERIOD.Month }, code)

  async function pay(checkoutId: string): Promise<void> {
    const { body, headers } = fake.pay(checkoutId)
    await subscriptions.handle(await subscriptions.receive(body, headers))
  }

  beforeAll(async () => {
    const test = await createTestDatabase('promo_codes')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await database.user.create({
      data: { id: admin, email: 'admin@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: now }
    })
    const store = new PrismaBillingStore(database, { gateway: FAKE_GATEWAY, mode: PAYMENT_MODE.Live })
    await store.saveBuying(BUYING.Everyone, null, admin, now)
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
    promos = new PromoCodes(new PrismaPromoStore(database), clock, randomUUID, fake.lowestPaymentCents)
    const tags = { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) }
    subscriptions = new Subscriptions(
      store,
      fake,
      catalog,
      new BuyingSwitch(store, tags, clock, true),
      { mode: PAYMENT_MODE.Live, returnUrl: 'https://quaerentor.test/plans' },
      clock,
      randomUUID,
      { warn: () => undefined },
      promos
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('has its permission in the super-admin role only, right after buying.manage', async () => {
    const roles = await database.role.findMany({ select: { id: true, permissions: true } })
    const holding = roles.filter(({ permissions }) => permissions.includes(PERMISSION.PromosManage))
    expect(holding.map(({ id }) => id)).toEqual(['00000000-0000-4000-8000-000000000001'])
    const permissions = holding[0]?.permissions ?? []
    expect(permissions.indexOf(PERMISSION.PromosManage)).toBe(permissions.indexOf(PERMISSION.BuyingManage) + 1)
  })

  it('keeps a code once by its name, in capitals, whoever made it, and lists the newest first', async () => {
    expect((await promos.create(codeOf({ code: 'FIRST' }), admin)).ok).toBe(true)
    later(1000)
    expect((await promos.create(codeOf({ code: 'SECOND' }), admin)).ok).toBe(true)
    expect((await promos.create(codeOf({ code: 'SECOND' }), admin)).ok).toBe(false)
    const { codes } = await promos.list()
    expect(codes.map(({ code }) => code)).toEqual(['SECOND', 'FIRST'])
    expect(codes[0]).toMatchObject({ createdBy: { id: admin, email: 'admin@example.com' }, uses: 0, reserved: 0 })
  })

  it('refuses a value the table does not hold, whatever the route lets through', async () => {
    const insert = (kind: string, value: number, span: string, payments: number | null): Promise<unknown> =>
      database.$executeRaw`insert into promo_codes (id, code, kind, value, span, payments, created_at)
        values (${randomUUID()}::uuid, ${`X${randomUUID().slice(0, 6)}`}, ${kind}, ${value}, ${span}, ${payments}, now())`
    await expect(insert('percent', 101, 'first', null)).rejects.toThrow()
    await expect(insert('weird', 5, 'first', null)).rejects.toThrow()
    await expect(insert('percent', 5, 'payments', null)).rejects.toThrow()
    await expect(insert('percent', 5, 'first', 3)).rejects.toThrow()
    await expect(insert('percent', 0, 'first', null)).rejects.toThrow()
    await expect(insert('percent', 5, 'first', null)).resolves.toBeDefined()
  })

  it('gives the last use of a code to one of many checkouts made at the same moment', async () => {
    const made = await promos.create(codeOf({ code: 'LASTONE', maxUses: 1 }), admin)
    expect(made.ok).toBe(true)
    const buyers = await Promise.all(Array.from({ length: 6 }, () => person()))
    const results = await Promise.all(buyers.map((buyer) => checkout(buyer, 'lastone')))
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.filter((result) => !result.ok)).toEqual(
      Array.from({ length: 5 }, () => ({ ok: false, error: BILLING_REFUSAL.PromoInvalid }))
    )
    expect(await database.promoUse.count({ where: { code: { code: 'LASTONE' } } })).toBe(1)
  })

  it('counts a use when the payment is confirmed, once, with its mode and its subscription, and the discount is held to the price told', async () => {
    await promos.create(codeOf({ code: 'HALF' }), admin)
    const buyer = await person()
    expect((await checkout(buyer, 'half')).ok).toBe(true)
    const checkoutId = fake.checkoutIds().at(-1) ?? ''
    expect(fake.discounts.get(checkoutId)).toMatchObject({ offCents: 150, payments: 1 })
    expect(await database.promoUse.findUnique({ where: { id: checkoutId } })).toMatchObject({
      state: 'reserved',
      mode: null,
      usedAt: null
    })
    expect((await promos.list()).codes.find(({ code }) => code === 'HALF')).toMatchObject({ uses: 0, reserved: 1 })

    await pay(checkoutId)
    await pay(checkoutId).catch(() => undefined)
    const subscription = await database.subscription.findFirstOrThrow({ where: { userId: buyer.id } })
    expect(await database.promoUse.findUnique({ where: { id: checkoutId } })).toMatchObject({
      state: 'used',
      mode: 'live',
      subscriptionId: subscription.id,
      userId: buyer.id
    })
    expect((await promos.list()).codes.find(({ code }) => code === 'HALF')).toMatchObject({ uses: 1, reserved: 0 })
    // It is the user's once; another user may use it
    expect(await promos.check(buyer.id, 'half', { period: PLAN_PERIOD.Month, amountCents: 300 })).toMatchObject({
      ok: false
    })
    const other = await person()
    expect((await promos.check(other.id, 'half', { period: PLAN_PERIOD.Month, amountCents: 300 })).ok).toBe(true)
  })

  it('counts a use by a test payment nowhere: not against the code’s uses, not as the user’s one use (17.15)', async () => {
    await promos.create(codeOf({ code: 'TESTED', maxUses: 1 }), admin)
    const tester = await person()
    expect((await checkout(tester, 'tested')).ok).toBe(true)
    const use = await database.promoUse.findUniqueOrThrow({ where: { id: fake.checkoutIds().at(-1) ?? '' } })
    // Paid in the test store: the use keeps its mode
    await database.promoUse.update({
      where: { id: use.id },
      data: { state: 'used', mode: PAYMENT_MODE.Test, usedAt: now }
    })

    expect((await promos.list()).codes.find(({ code }) => code === 'TESTED')).toMatchObject({ uses: 0, reserved: 0 })
    expect((await promos.check(tester.id, 'tested', { period: PLAN_PERIOD.Month, amountCents: 300 })).ok).toBe(true)
    expect((await checkout(await person(), 'tested')).ok).toBe(true)
  })

  it('does not use a code up by a checkout that was left, and a use given back frees it at once', async () => {
    await promos.create(codeOf({ code: 'LEFT', maxUses: 1 }), admin)
    const [ann, bob] = [await person(), await person()] as const
    expect((await checkout(ann, 'left')).ok).toBe(true)
    expect(await checkout(bob, 'left')).toEqual({ ok: false, error: BILLING_REFUSAL.PromoInvalid })
    later(PROMO_RESERVATION_MS + PROMO_HOLD_GRACE_MS)
    expect((await checkout(bob, 'left')).ok).toBe(true)
    // The gateway refusing the checkout gives its use back
    await promos.create(codeOf({ code: 'GIVEBACK', maxUses: 1 }), admin)
    const cat = await person()
    fake.refuseWith('down')
    expect(await checkout(cat, 'giveback')).toEqual({ ok: false, error: BILLING_REFUSAL.GatewayRefused })
    fake.refuseWith(null)
    expect(await database.promoUse.count({ where: { code: { code: 'GIVEBACK' } } })).toBe(0)
    expect((await checkout(cat, 'giveback')).ok).toBe(true)
  })

  it('knows a discount still lasts by the code of the payment that made the subscription', async () => {
    await promos.create(codeOf({ code: 'YEAR', span: PROMO_SPAN.Payments, payments: 3 }), admin)
    const buyer = await person()
    expect((await checkout(buyer, 'year')).ok).toBe(true)
    await pay(fake.checkoutIds().at(-1) ?? '')
    const subscription = await database.subscription.findFirstOrThrow({ where: { userId: buyer.id } })
    expect(await promos.discountActive(subscription.id)).toBe(true)
    later(95 * 24 * 60 * 60 * 1000)
    expect(await promos.discountActive(subscription.id)).toBe(false)
    expect(await promos.discountActive(randomUUID())).toBe(false)
  })

  it('keeps a use when the account that made it is erased, so that the count of the code holds', async () => {
    await promos.create(codeOf({ code: 'KEPT', maxUses: 1 }), admin)
    const buyer = await person()
    expect((await checkout(buyer, 'kept')).ok).toBe(true)
    await pay(fake.checkoutIds().at(-1) ?? '')
    await database.subscription.deleteMany({ where: { userId: buyer.id } })
    await database.billingCheckout.deleteMany({ where: { userId: buyer.id } })
    await database.user.delete({ where: { id: buyer.id } })
    const uses = await database.promoUse.findMany({ where: { code: { code: 'KEPT' } } })
    expect(uses).toMatchObject([{ state: 'used', userId: null }])
    expect((await promos.list()).codes.find(({ code }) => code === 'KEPT')).toMatchObject({ uses: 1, state: 'used_up' })
  })

  it('changes each thing that may change, finds no code that is not there, and gives back a use only while it is held', async () => {
    const store = new PrismaPromoStore(database)
    const made = await promos.create(codeOf({ code: 'CHANGEME' }), admin)
    if (!made.ok) throw new Error('not made')
    const ends = '2027-05-01T10:00:00.000Z'
    expect(await store.change(made.value.id, { expiresAt: ends }, now)).toMatchObject({ expiresAt: new Date(ends) })
    expect(
      await store.change(made.value.id, { expiresAt: null, maxUses: 7, note: 'n', active: false }, now)
    ).toMatchObject({
      expiresAt: null,
      maxUses: 7,
      note: 'n',
      active: false
    })
    expect(await store.change(randomUUID(), { active: true }, now)).toBeNull()
    expect(await store.byCode('NO-SUCH-CODE')).toBeNull()

    await promos.change(made.value.id, { active: true })
    const buyer = await person()
    expect((await checkout(buyer, 'changeme')).ok).toBe(true)
    const held = fake.checkoutIds().at(-1) ?? ''
    await pay(held)
    // A use that is paid is not given back
    await store.release(held)
    expect(await database.promoUse.findUnique({ where: { id: held } })).toMatchObject({ state: 'used' })
    expect(await store.usedBy(randomUUID())).toBeNull()
  })

  it('counts the hold of an erased account as a holder of its own, and a use with no subscription left as none', async () => {
    const store = new PrismaPromoStore(database)
    const made = await promos.create(codeOf({ code: 'ERASED', maxUses: 2 }), admin)
    if (!made.ok) throw new Error('not made')
    const [gone, other] = [await person(), await person()] as const
    expect((await checkout(gone, 'erased')).ok).toBe(true)
    await database.billingCheckout.deleteMany({ where: { userId: gone.id } })
    await database.user.delete({ where: { id: gone.id } })
    expect((await promos.list()).codes.find(({ code }) => code === 'ERASED')).toMatchObject({ reserved: 1 })
    // One use is held by the erased account's checkout, one left for another
    expect((await checkout(other, 'erased')).ok).toBe(true)
    const third = await person()
    expect(await checkout(third, 'erased')).toEqual({ ok: false, error: BILLING_REFUSAL.PromoInvalid })

    const use = await database.promoUse.findFirstOrThrow({ where: { userId: other.id, codeId: made.value.id } })
    const missing = randomUUID()
    await database.promoUse.update({
      where: { id: use.id },
      data: { state: 'used', mode: 'test', usedAt: now, subscriptionId: missing }
    })
    expect(await store.usedBy(missing)).toBeNull()
  })

  function later(ms: number): void {
    now = new Date(now.getTime() + ms)
  }
})
