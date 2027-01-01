import { randomUUID } from 'node:crypto'
import { AdminBilling } from '../../src/billing/application/admin-billing.js'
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
    expect(await ids({ mode: 'test', email: 'ANN.smith' })).toEqual(['sub_test'])
    expect(await ids({ mode: 'test', email: '100%_' })).toEqual(['sub_bob'])
    expect(await ids({ mode: 'test', email: '%%%' })).toEqual([])
    expect(await ids({ mode: 'test', email: 'example.com' })).toEqual(['sub_bob', 'sub_test'])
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
})
