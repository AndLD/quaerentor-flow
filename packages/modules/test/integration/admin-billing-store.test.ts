import { randomUUID } from 'node:crypto'
import { PAYMENT_MODE } from '@quaerentor/contracts'
import { readFileSync } from 'node:fs'
import { AdminBilling } from '../../src/billing/application/admin-billing.js'
import { PrismaBillingStore } from '../../src/billing/infrastructure/prisma-billing-store.js'
import type { StoredPayment } from '../../src/billing/application/billing-payments.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { PrismaAdminBillingStore } from '../../src/billing/infrastructure/prisma-admin-billing-store.js'
import { createTestDatabase } from './support/test-database.js'

// What the admins' page reads of the subscriptions and the events (task 17.8), from PostgreSQL: the modes apart, the filters, the pages with their
// tie-break, the events of the user's own subscriptions only, and none of the body of an event as it came.

describe('the admins’ reading of the billing in the store (task 17.8)', () => {
  let database: Database
  let drop: () => Promise<void>
  let billing: AdminBilling
  const ann = randomUUID()
  const bob = randomUUID()
  const started = new Date('2027-01-10T12:00:00Z')
  let priceId = ''
  let smallerId = ''

  async function subscribe(
    userId: string | null,
    mode: string,
    gatewaySubscriptionId: string,
    rest: { state?: string; startedAt?: Date; id?: string; endReason?: string; nextPriceId?: string } = {}
  ): Promise<string> {
    const id = rest.id ?? randomUUID()
    await database.subscription.create({
      data: {
        id,
        userId,
        gateway: 'creem',
        gatewaySubscriptionId,
        gatewayCustomerId: `cus_of_${gatewaySubscriptionId}`,
        mode,
        priceId,
        planId: 'plus',
        period: 'month',
        state: rest.state ?? 'active',
        periodEnd: new Date('2027-02-10T12:00:00Z'),
        nextPriceId: rest.nextPriceId ?? null,
        lastEventAt: started,
        startedAt: rest.startedAt ?? started,
        endReason: rest.endReason ?? null,
        ...(rest.state === 'ended' && { endedAt: started })
      }
    })
    return id
  }

  async function told(
    id: string,
    gatewaySubscriptionId: string,
    kind: string,
    at: Date,
    mode = 'test',
    handled = true
  ): Promise<void> {
    await database.billingEvent.create({
      data: {
        gateway: 'creem',
        id,
        gatewayKind: `subscription.${kind}`,
        kind,
        mode,
        occurredAt: at,
        event: { id, kind, subscription: { subscriptionId: gatewaySubscriptionId } },
        rawBody: 'the body as it came: whsec_secret_of_the_gateway',
        receivedAt: at,
        handledAt: handled ? at : null,
        outcome: handled ? 'applied' : null
      }
    })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('admin_billing_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    billing = new AdminBilling(new PrismaAdminBillingStore(database))
    for (const [id, email] of [
      [ann, 'Ann.Smith@Example.com'],
      [bob, '100%_sure@example.com']
    ] as const) {
      await database.user.create({
        data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', plan: 'plus', createdAt: started }
      })
    }
    const prices = await database.planPrice.findMany({ where: { retiredAt: null, period: 'month' } })
    priceId = prices.find(({ planId }) => planId === 'pro')?.id ?? ''
    smallerId = prices.find(({ planId }) => planId === 'plus')?.id ?? ''
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps the modes apart, and names the holder, the price held and the smaller plan that waits', async () => {
    const live = await subscribe(ann, 'live', 'sub_live', { nextPriceId: smallerId })
    await subscribe(ann, 'test', 'sub_test', { startedAt: new Date(started.getTime() + 1000) })

    const list = await billing.search({ mode: 'live' })

    expect(list.subscriptions).toMatchObject([
      {
        id: live,
        user: { id: ann, email: 'Ann.Smith@Example.com' },
        mode: 'live',
        state: 'active',
        gatewaySubscriptionId: 'sub_live',
        gatewayCustomerId: 'cus_of_sub_live',
        price: { currency: 'USD' },
        // No promo code gives a discount yet (task 17.5)
        discount: null,
        next: { planId: 'plus', period: 'month' }
      }
    ])
    expect(list.subscriptions[0]?.price.amountCents).toBeGreaterThan(0)
    expect(
      (await billing.search({ mode: 'test' })).subscriptions.map(({ gatewaySubscriptionId }) => gatewaySubscriptionId)
    ).toEqual(['sub_test'])
  })

  it('filters by a state, and by a part of the email without regard to the case, and a % or a _ in it is a letter', async () => {
    await subscribe(bob, 'test', 'sub_bob', { state: 'pastDue', startedAt: new Date(started.getTime() + 2000) })

    const ids = async (search: Parameters<AdminBilling['search']>[0]): Promise<string[]> =>
      (await billing.search(search)).subscriptions.map(({ gatewaySubscriptionId }) => gatewaySubscriptionId)

    expect(await ids({ mode: 'test', state: 'pastDue' })).toEqual(['sub_bob'])
    expect(await ids({ mode: 'test', user: 'ANN.smith' })).toEqual(['sub_test'])
    expect(await ids({ mode: 'test', user: '100%_' })).toEqual(['sub_bob'])
    expect(await ids({ mode: 'test', user: '%%%' })).toEqual([])
    expect(await ids({ mode: 'test', user: 'example.com' })).toEqual(['sub_bob', 'sub_test'])
  })

  it('pages the newest first, with the id as the tie-break for the ones that began together', async () => {
    const same = new Date(started.getTime() + 60_000)
    const ids = [1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`)
    for (const id of ids) await subscribe(ann, 'live', `sub_same_${id.slice(-2)}`, { id, startedAt: same })

    const seen: string[] = []
    let after: { startedAt: string; id: string } | undefined
    for (let page = 0; page < 10; page++) {
      const answer = await billing.search({ mode: 'live', ...(after !== undefined && { after }) })
      seen.push(...answer.subscriptions.map(({ id }) => id))
      if (answer.next === null) break
      after = answer.next
    }

    // Five that began together come first, the id as the tie-break, newest id first; then the one that began before them
    expect(seen.slice(0, 5)).toEqual([...ids].reverse())
    expect(new Set(seen).size).toBe(seen.length)
    expect(seen).toHaveLength(6)
  })

  it('reads the events of a user’s own subscriptions only, the newest first, and never the body as it came', async () => {
    await told('evt_a1', 'sub_test', 'paid', new Date(started.getTime() + 10_000))
    await told('evt_a2', 'sub_test', 'paymentFailed', new Date(started.getTime() + 20_000), 'test', false)
    await told('evt_live', 'sub_live', 'paid', new Date(started.getTime() + 15_000), 'live')
    await told('evt_bob', 'sub_bob', 'paid', new Date(started.getTime() + 30_000))

    const result = await billing.ofUser(ann)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.events.map(({ id }) => id)).toEqual(['evt_a2', 'evt_live', 'evt_a1'])
    expect(result.value.events[0]).toMatchObject({
      kind: 'paymentFailed',
      gatewayKind: 'subscription.paymentFailed',
      mode: 'test',
      handledAt: null,
      outcome: null,
      gatewaySubscriptionId: 'sub_test'
    })
    expect(result.value.events[1]).toMatchObject({ mode: 'live', gatewaySubscriptionId: 'sub_live' })
    expect(JSON.stringify(result.value)).not.toMatch(/whsec|body as it came/)
    expect(result.value.plan).toBe('plus')
  })

  it('reads a user with no subscription as no events, and a user who is not there as none', async () => {
    const lone = randomUUID()
    await database.user.create({
      data: { id: lone, email: 'lone@example.com', language: 'en', timeZone: 'UTC', createdAt: started }
    })

    expect(await billing.ofUser(lone)).toMatchObject({ ok: true, value: { subscriptions: [], events: [] } })
    expect(await billing.ofUser(randomUUID())).toEqual({ ok: false, error: 'no-such-user' })
  })

  it('keeps a subscription whose account is erased in the list, with no one named', async () => {
    const orphan = await subscribe(null, 'test', 'sub_orphan', {
      state: 'ended',
      endReason: 'refund',
      startedAt: new Date(started.getTime() + 5000)
    })

    const found = (await billing.search({ mode: 'test', state: 'ended' })).subscriptions

    expect(found).toMatchObject([{ id: orphan, user: null, state: 'ended', endReason: 'refund' }])
    expect(found[0]?.endedAt).not.toBeNull()
  })

  it('filters by a plan, a period and a user by their id', async () => {
    await subscribe(ann, 'live', 'sub_year', { startedAt: new Date(started.getTime() + 90_000) })

    const ids = async (search: Parameters<AdminBilling['search']>[0]): Promise<string[]> =>
      (await billing.search(search)).subscriptions.map(({ gatewaySubscriptionId }) => gatewaySubscriptionId)

    expect(await ids({ mode: 'live', plan: 'pro' })).toEqual([])
    expect(await ids({ mode: 'live', plan: 'plus', user: bob })).toEqual([])
    expect((await ids({ mode: 'live', user: ann.toUpperCase() })).length).toBeGreaterThan(5)
    expect(await ids({ mode: 'test', user: bob })).toEqual(['sub_bob'])
  })

  it('takes a period, and the place to start after, of the store itself (the page asks for fifty at a time)', async () => {
    const store = new PrismaAdminBillingStore(database)
    const all = await store.search({ mode: 'live' }, 100)
    const [first, ...rest] = all
    expect(first).toBeDefined()

    const later = await store.search(
      { mode: 'live', period: 'month', after: { startedAt: first?.startedAt ?? started, id: first?.id ?? '' } },
      100
    )

    expect(later.map(({ id }) => id)).toEqual(rest.map(({ id }) => id))
    expect(await store.search({ mode: 'live', period: 'year' }, 100)).toEqual([])
  })
})

describe('the payments the admins read, and the totals of the live mode (task 17.8)', () => {
  let database: Database
  let drop: () => Promise<void>
  let billing: AdminBilling
  let store: PrismaBillingStore
  const ann = randomUUID()
  const bob = randomUUID()
  const cy = randomUUID()
  const at = (minutes: number): Date => new Date(new Date('2027-01-20T10:00:00Z').getTime() + minutes * 60_000)
  let priceId = ''
  let yearlyId = ''

  const payment = (rest: Partial<StoredPayment>): StoredPayment => ({
    id: randomUUID(),
    gateway: 'creem',
    eventId: `evt_${randomUUID()}`,
    gatewaySubscriptionId: 'sub_ann',
    userId: ann,
    mode: 'live',
    result: 'paid',
    reason: 'renewal',
    transactionId: null,
    amountCents: 300,
    currency: 'USD',
    planId: 'plus',
    period: 'month',
    occurredAt: at(0),
    ...rest
  })

  const keep = (row: StoredPayment): Promise<void> => store.transaction((unit) => unit.savePayment(row))

  async function hold(
    userId: string,
    mode: string,
    gatewaySubscriptionId: string,
    state: string,
    period: string,
    price: string
  ): Promise<void> {
    await database.subscription.create({
      data: {
        id: randomUUID(),
        userId,
        gateway: 'creem',
        gatewaySubscriptionId,
        mode,
        priceId: price,
        planId: 'plus',
        period,
        state,
        lastEventAt: at(0),
        startedAt: at(0)
      }
    })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('admin_billing_payments')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaBillingStore(database, { gateway: 'creem', mode: PAYMENT_MODE.Live })
    billing = new AdminBilling(new PrismaAdminBillingStore(database))
    for (const [id, email, plan] of [
      [ann, 'ann@example.com', 'plus'],
      [bob, 'bob@example.com', 'free'],
      [cy, 'cy@example.com', 'pro']
    ] as const) {
      await database.user.create({ data: { id, email, language: 'en', timeZone: 'UTC', plan, createdAt: at(0) } })
    }
    const prices = await database.planPrice.findMany({ where: { retiredAt: null, planId: 'plus' } })
    priceId = prices.find(({ period }) => period === 'month')?.id ?? ''
    yearlyId = prices.find(({ period }) => period === 'year')?.id ?? ''
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps a payment once for its event, and once for its transaction and result, and both results of one transaction', async () => {
    const first = payment({ reason: 'first', transactionId: 'tran_1', occurredAt: at(1) })
    await keep(first)
    await keep({ ...first, id: randomUUID() })
    await keep({ ...first, id: randomUUID(), eventId: 'evt_of_the_subscription' })
    await keep({
      ...first,
      id: randomUUID(),
      eventId: 'evt_refund',
      result: 'refunded',
      reason: null,
      occurredAt: at(2)
    })

    const list = await billing.searchPayments({ mode: 'live' })

    expect(list.payments.map(({ result, reason }) => [result, reason])).toEqual([
      ['refunded', null],
      ['paid', 'first']
    ])
  })

  it('reads what a payment says of the amount, and not what it does not', async () => {
    await keep(payment({ result: 'failed', reason: null, amountCents: null, currency: null, occurredAt: at(3) }))
    await keep(payment({ amountCents: 1234, currency: 'USD', occurredAt: at(4), userId: null }))

    const list = await billing.searchPayments({ mode: 'live' })

    expect(list.payments.map(({ result, amount }) => [result, amount])).toEqual([
      ['paid', { amountCents: 1234, currency: 'USD' }],
      ['failed', null],
      ['refunded', { amountCents: 300, currency: 'USD' }],
      ['paid', { amountCents: 300, currency: 'USD' }]
    ])
    expect(list.payments[0]?.user).toBeNull()
    expect(list.payments[1]).toMatchObject({
      user: { id: ann, email: 'ann@example.com' },
      planId: 'plus',
      period: 'month'
    })
  })

  it('filters by result, mode, the days from and to (whole days) and a user by id or by a part of the email', async () => {
    await keep(payment({ mode: 'test', occurredAt: at(5) }))
    await keep(payment({ userId: bob, gatewaySubscriptionId: 'sub_bob', occurredAt: new Date('2027-02-03T23:59:00Z') }))
    const results = async (search: Parameters<AdminBilling['searchPayments']>[0]): Promise<number> =>
      (await billing.searchPayments(search)).payments.length

    expect(await results({ mode: 'test' })).toBe(1)
    expect(await results({ mode: 'live', result: 'failed' })).toBe(1)
    expect(await results({ mode: 'live', from: '2027-02-03', to: '2027-02-03' })).toBe(1)
    expect(await results({ mode: 'live', from: '2027-02-04' })).toBe(0)
    expect(await results({ mode: 'live', to: '2027-01-20' })).toBe(4)
    expect(await results({ mode: 'live', user: bob })).toBe(1)
    expect(await results({ mode: 'live', user: 'BOB@exa' })).toBe(1)
    expect(await results({ mode: 'live', user: '%%%' })).toBe(0)
  })

  it('pages the newest first, with the id as the tie-break for the payments of one moment', async () => {
    const moment = new Date('2027-03-01T00:00:00Z')
    const ids = [1, 2, 3].map((n) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`)
    for (const id of ids) await keep(payment({ id, occurredAt: moment }))

    const seen: string[] = []
    let after: { at: string; id: string } | undefined
    for (let page = 0; page < 20; page++) {
      const answer = await billing.searchPayments({ mode: 'live', ...(after !== undefined && { after }) })
      seen.push(...answer.payments.map(({ id }) => id))
      if (answer.next === null) break
      after = answer.next
    }

    expect(seen.slice(0, 3)).toEqual([...ids].reverse())
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('takes the place to start after of the store itself, for the payments', async () => {
    const store = new PrismaAdminBillingStore(database)
    const all = await store.searchPayments({ mode: 'live' }, 100)
    const [first, ...rest] = all
    expect(first).toBeDefined()

    const later = await store.searchPayments(
      { mode: 'live', after: { at: first?.occurredAt ?? at(0), id: first?.id ?? '' } },
      100
    )

    expect(later.map(({ id }) => id)).toEqual(rest.map(({ id }) => id))
  })

  it('counts each total of the live mode only: ending, yearly, failed, test and a plan given or a trial among the subscriptions', async () => {
    // Ann: a live monthly plan at $3 (active); Bob: a yearly plan at $18 (active) and a test one; Cy's Pro was given by an admin, and he has no subscription
    await hold(ann, 'live', 'live_ann', 'active', 'month', priceId)
    await hold(bob, 'live', 'live_bob', 'active', 'year', yearlyId)
    await hold(bob, 'test', 'test_bob', 'active', 'month', priceId)
    await hold(bob, 'live', 'live_bob_old', 'ended', 'month', priceId)

    const first = await billing.totals()

    expect(first).toEqual({ payingUsers: 2, monthlyIncome: { amountCents: 300 + 150, currency: 'USD' }, failedOpen: 0 })

    await database.subscription.update({
      where: { gateway_gatewaySubscriptionId: { gateway: 'creem', gatewaySubscriptionId: 'live_bob' } },
      data: { state: 'ending' }
    })
    await database.subscription.update({
      where: { gateway_gatewaySubscriptionId: { gateway: 'creem', gatewaySubscriptionId: 'live_ann' } },
      data: { state: 'pastDue' }
    })

    expect(await billing.totals()).toEqual({
      payingUsers: 2,
      monthlyIncome: { amountCents: 300, currency: 'USD' },
      failedOpen: 1
    })
  })

  it('reads the discount a subscription runs under from its promo code (task 17.5): listed, taken off the next payment and the income, and gone with its last payment', async () => {
    await hold(cy, 'live', 'live_cy', 'active', 'month', priceId)
    const { id: subscriptionId } = await database.subscription.findUniqueOrThrow({
      where: { gateway_gatewaySubscriptionId: { gateway: 'creem', gatewaySubscriptionId: 'live_cy' } }
    })
    const income = async (): Promise<number> => (await billing.totals()).monthlyIncome.amountCents
    const mine = async (): Promise<{ discount: unknown; next: number | undefined }> => {
      const [found] = (await billing.search({ mode: 'live', user: cy })).subscriptions
      return { discount: found?.discount, next: found?.nextPayment?.amountCents }
    }
    const codeOf = (): Promise<string | null> => store.transaction((unit) => unit.discountCodeOf(subscriptionId))
    const before = await income()
    expect(await mine()).toEqual({ discount: null, next: 300 })
    expect(await codeOf()).toBeNull()

    const code = await database.promoCode.create({
      data: {
        id: randomUUID(),
        code: 'SPRING',
        kind: 'percent',
        value: 20,
        span: 'payments',
        payments: 3,
        createdAt: at(-60)
      }
    })
    await database.promoUse.create({
      data: {
        id: randomUUID(),
        codeId: code.id,
        userId: cy,
        state: 'used',
        reservedUntil: at(-10),
        subscriptionId,
        mode: 'live',
        createdAt: at(-20),
        usedAt: at(0)
      }
    })

    // 20% of $3 is 60 cents off each of the three payments
    expect(await mine()).toEqual({
      discount: { code: 'SPRING', kind: 'percent', value: 20, paymentsLeft: 3 },
      next: 240
    })
    expect(await income()).toBe(before - 60)
    expect(await codeOf()).toBe('SPRING')

    // A payment of the subscription since the checkout counts, and so does not one before it, of the other mode, a failed one or a bigger plan's difference
    await keep(payment({ gatewaySubscriptionId: 'live_cy', userId: cy, reason: 'first', occurredAt: at(-15) }))
    await keep(payment({ gatewaySubscriptionId: 'live_cy', userId: cy, occurredAt: at(-40) }))
    await keep(payment({ gatewaySubscriptionId: 'live_cy', userId: cy, mode: 'test', occurredAt: at(2) }))
    await keep(payment({ gatewaySubscriptionId: 'live_cy', userId: cy, result: 'failed', occurredAt: at(3) }))
    await keep(payment({ gatewaySubscriptionId: 'live_cy', userId: cy, reason: 'difference', occurredAt: at(4) }))
    expect((await mine()).discount).toMatchObject({ paymentsLeft: 2 })

    await keep(payment({ gatewaySubscriptionId: 'live_cy', userId: cy, occurredAt: at(5) }))
    await keep(payment({ gatewaySubscriptionId: 'live_cy', userId: cy, occurredAt: at(6) }))

    expect(await mine()).toEqual({ discount: null, next: 300 })
    expect(await income()).toBe(before)
    expect(await codeOf()).toBeNull()
  })

  it('leaves a test payment out of every live view: the discount of a test subscription, the live income, the live lists, the live payments', async () => {
    const before = { totals: await billing.totals(), live: await billing.search({ mode: 'live', user: bob }) }
    await hold(bob, 'test', 'test_bob_promo', 'active', 'month', priceId)
    const { id: subscriptionId } = await database.subscription.findUniqueOrThrow({
      where: { gateway_gatewaySubscriptionId: { gateway: 'creem', gatewaySubscriptionId: 'test_bob_promo' } }
    })
    const code = await database.promoCode.create({
      data: { id: randomUUID(), code: 'ONLYTEST', kind: 'percent', value: 50, span: 'forever', createdAt: at(-60) }
    })
    await database.promoUse.create({
      data: {
        id: randomUUID(),
        codeId: code.id,
        userId: bob,
        state: 'used',
        reservedUntil: at(-10),
        subscriptionId,
        mode: 'test',
        createdAt: at(-20),
        usedAt: at(0)
      }
    })
    await keep(
      payment({
        gatewaySubscriptionId: 'test_bob_promo',
        userId: bob,
        mode: 'test',
        amountCents: 150,
        occurredAt: at(9)
      })
    )

    expect(await billing.totals()).toEqual(before.totals)
    expect(await billing.search({ mode: 'live', user: bob })).toEqual(before.live)
    const livePayments = await billing.searchPayments({ mode: 'live', user: bob })
    expect(livePayments.payments.map(({ gatewaySubscriptionId }) => gatewaySubscriptionId)).not.toContain(
      'test_bob_promo'
    )
    // Apart, in its own mode, the test one is there with its discount
    const test = await billing.search({ mode: 'test', user: bob })
    expect(
      test.subscriptions.find(({ gatewaySubscriptionId }) => gatewaySubscriptionId === 'test_bob_promo')?.discount
    ).toMatchObject({
      code: 'ONLYTEST',
      paymentsLeft: null
    })
    expect(
      (await billing.searchPayments({ mode: 'test', user: bob })).payments.map(({ amount }) => amount?.amountCents)
    ).toContain(150)
  })

  it('lists no discount for a subscription whose checkout used no code, or a code that has not been confirmed', async () => {
    const found = await billing.search({ mode: 'live', user: ann })

    expect(found.subscriptions.length).toBeGreaterThan(0)
    expect(found.subscriptions.map(({ discount }) => discount)).toEqual(found.subscriptions.map(() => null))
    expect(await store.transaction((unit) => unit.discountCodeOf(randomUUID()))).toBeNull()
  })

  it('fills the payments from the events stored before, with no amount and no reason, once for each event that was applied', async () => {
    const sql = readFileSync(
      new URL('../../prisma/migrations/20270117120000_billing_payments/migration.sql', import.meta.url),
      'utf8'
    )
    const statement = /INSERT INTO "billing_payments"[\s\S]*?;\n/.exec(sql)?.[0] ?? ''
    expect(statement).not.toBe('')
    const event = (id: string, kind: string, outcome: string | null, handled: boolean): Promise<unknown> =>
      database.billingEvent.create({
        data: {
          gateway: 'creem',
          id,
          gatewayKind: 'x',
          kind,
          mode: 'live',
          occurredAt: at(200),
          event: { subscription: { subscriptionId: 'live_ann' } },
          rawBody: '{}',
          receivedAt: at(200),
          handledAt: handled ? at(200) : null,
          outcome
        }
      })
    await event('old_paid', 'paid', 'applied', true)
    await event('old_failed', 'paymentFailed', 'applied', true)
    await event('old_cancelled', 'cancelled', 'applied', true)
    await event('old_older', 'paid', 'older', true)
    await event('old_waiting', 'paid', null, false)

    await database.$executeRawUnsafe(statement)

    const filled = await database.billingPayment.findMany({
      where: { eventId: { startsWith: 'old_' } },
      orderBy: { eventId: 'asc' }
    })
    expect(
      filled.map(({ eventId, result, amountCents, reason, userId, planId }) => [
        eventId,
        result,
        amountCents,
        reason,
        userId,
        planId
      ])
    ).toEqual([
      ['old_failed', 'failed', null, null, ann, 'plus'],
      ['old_paid', 'paid', null, null, ann, 'plus']
    ])
  })
})
