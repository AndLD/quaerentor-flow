import { NotFoundException } from '@nestjs/common'
import { BILLING_EVENTS_SHOWN, BILLING_PAGE_SIZE, PERMISSION } from '@quaerentor/contracts'
import { requiredOf } from '../../src/access/interfaces/permitted.guard.js'
import {
  AdminBilling,
  type AdminBillingStore,
  type EventRecord,
  type HeldRecord,
  type PaymentQuery,
  type PaymentRecord,
  totalsOf,
  type SubscriptionQuery,
  type SubscriptionRecord
} from '../../src/billing/application/admin-billing.js'
import { BillingAdminController } from '../../src/billing/interfaces/billing-admin.controller.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const START = new Date('2027-01-10T12:00:00Z')

const record = (number: number, rest: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
  user: { id: ANN, email: 'ann@example.com' },
  gateway: 'creem',
  gatewaySubscriptionId: `sub_${String(number)}`,
  gatewayCustomerId: `cus_${String(number)}`,
  mode: 'test',
  planId: 'plus',
  period: 'month',
  state: 'active',
  price: { amountCents: 300, currency: 'USD' },
  periodEnd: new Date('2027-02-10T12:00:00Z'),
  next: null,
  startedAt: new Date(START.getTime() - number * 1000),
  endedAt: null,
  discount: null,
  endReason: null,
  ...rest
})

const eventOf = (id: string, rest: Partial<EventRecord> = {}): EventRecord => ({
  id,
  gateway: 'creem',
  gatewaySubscriptionId: 'sub_1',
  kind: 'paid',
  gatewayKind: 'subscription.paid',
  mode: 'test',
  occurredAt: START,
  handledAt: START,
  outcome: 'applied',
  ...rest
})

/** A store that answers what it is given and keeps what it was asked. */
class Store implements AdminBillingStore {
  readonly queries: { query: SubscriptionQuery; most: number }[] = []
  readonly paymentQueries: { query: PaymentQuery; most: number }[] = []
  readonly heldAsks: string[] = []
  readonly eventAsks: { of: readonly { gateway: string; gatewaySubscriptionId: string }[]; most: number }[] = []
  constructor(
    private readonly subscriptions: readonly SubscriptionRecord[] = [],
    private readonly events: readonly EventRecord[] = [],

    private readonly user_: { id: string; email: string | null; plan: string } | null = {
      id: ANN,
      email: 'ann@example.com',
      plan: 'plus'
    },
    private readonly payments: readonly PaymentRecord[] = [],
    private readonly held_: readonly HeldRecord[] = []
  ) {}

  search(query: SubscriptionQuery, most: number): Promise<readonly SubscriptionRecord[]> {
    this.queries.push({ query, most })
    return Promise.resolve(this.subscriptions.slice(0, most))
  }

  searchPayments(query: PaymentQuery, most: number): Promise<readonly PaymentRecord[]> {
    this.paymentQueries.push({ query, most })
    return Promise.resolve(this.payments.slice(0, most))
  }

  held(mode: string): Promise<readonly HeldRecord[]> {
    this.heldAsks.push(mode)
    return Promise.resolve(this.held_)
  }

  user(): ReturnType<AdminBillingStore['user']> {
    return Promise.resolve(this.user_)
  }

  subscriptionsOf(): Promise<readonly SubscriptionRecord[]> {
    return Promise.resolve(this.subscriptions)
  }

  eventsOf(
    of: readonly { gateway: string; gatewaySubscriptionId: string }[],
    most: number
  ): Promise<readonly EventRecord[]> {
    this.eventAsks.push({ of, most })
    return Promise.resolve(this.events)
  }
}

describe('what the admins see of the billing (task 17.8)', () => {
  it('lists a page of the subscriptions with the times as text, and no next page when they fit', async () => {
    const store = new Store([
      record(1, { endedAt: START, endReason: 'refund', state: 'ended' }),
      record(2, { periodEnd: null })
    ])

    const list = await new AdminBilling(store).search({ mode: 'test' })

    expect(list.next).toBeNull()
    expect(list.subscriptions).toMatchObject([
      {
        id: record(1).id,
        state: 'ended',
        endReason: 'refund',
        endedAt: START.toISOString(),
        periodEnd: '2027-02-10T12:00:00.000Z'
      },
      { id: record(2).id, periodEnd: null, endedAt: null, gatewaySubscriptionId: 'sub_2', gatewayCustomerId: 'cus_2' }
    ])
    expect(JSON.stringify(list)).not.toContain('card')
  })

  it('asks for one more than a page, gives the page and names where the next starts', async () => {
    const all = Array.from({ length: BILLING_PAGE_SIZE + 1 }, (_each, index) => record(index + 1))
    const store = new Store(all)

    const list = await new AdminBilling(store).search({
      mode: 'live',
      state: 'pastDue',
      plan: 'plus',
      period: 'month',
      user: 'ann@'
    })

    expect(store.queries).toEqual([
      {
        query: { mode: 'live', state: 'pastDue', plan: 'plus', period: 'month', user: { email: 'ann@' } },
        most: BILLING_PAGE_SIZE + 1
      }
    ])
    expect(list.subscriptions).toHaveLength(BILLING_PAGE_SIZE)
    expect(list.next).toEqual({
      startedAt: record(BILLING_PAGE_SIZE).startedAt.toISOString(),
      id: record(BILLING_PAGE_SIZE).id
    })
  })

  it('starts after the place it is given, and leaves out a filter that is not set', async () => {
    const store = new Store()
    const after = { startedAt: START.toISOString(), id: record(1).id }

    await new AdminBilling(store).search({ mode: 'test', after })

    expect(store.queries[0]?.query).toEqual({ mode: 'test', after: { startedAt: START, id: record(1).id } })
  })

  it('gives one user’s plan, subscriptions in both modes and the events of them, asking for the newest', async () => {
    const store = new Store(
      [record(1), record(2, { mode: 'live' })],
      [eventOf('evt_1'), eventOf('evt_2', { handledAt: null, outcome: null, kind: 'paymentFailed' })]
    )

    const result = await new AdminBilling(store).ofUser(ANN)

    expect(result).toMatchObject({
      ok: true,
      value: {
        user: { id: ANN, email: 'ann@example.com' },
        plan: 'plus',
        subscriptions: [{ mode: 'test' }, { mode: 'live' }],
        events: [
          { id: 'evt_1', occurredAt: START.toISOString(), handledAt: START.toISOString(), outcome: 'applied' },
          { id: 'evt_2', handledAt: null, outcome: null, kind: 'paymentFailed' }
        ]
      }
    })
    expect(store.eventAsks).toMatchObject([
      {
        of: [
          { gateway: 'creem', gatewaySubscriptionId: 'sub_1' },
          { gateway: 'creem', gatewaySubscriptionId: 'sub_2' }
        ],
        most: BILLING_EVENTS_SHOWN
      }
    ])
  })

  it('answers that a user is not there without reading their subscriptions, and shows an erased account’s email as nothing', async () => {
    expect(await new AdminBilling(new Store([], [], null)).ofUser(ANN)).toEqual({ ok: false, error: 'no-such-user' })

    const erased = await new AdminBilling(new Store([record(1, { user: null })])).search({ mode: 'test' })
    expect(erased.subscriptions[0]?.user).toBeNull()
  })
})

const paymentRecord = (number: number, rest: Partial<PaymentRecord> = {}): PaymentRecord => ({
  id: `00000000-0000-4000-8000-0000000001${String(number).padStart(2, '0')}`,
  user: { id: ANN, email: 'ann@example.com' },
  gatewaySubscriptionId: 'sub_1',
  planId: 'plus',
  period: 'month',
  reason: 'renewal',
  result: 'paid',
  amountCents: 300,
  currency: 'USD',
  mode: 'live',
  occurredAt: new Date(START.getTime() - number * 1000),
  ...rest
})

describe('the next payment, the user of a search and the payments (task 17.8)', () => {
  it('gives the next payment of an active subscription with its day, at the waiting plan’s price, and none for the others', async () => {
    const waiting = { planId: 'plus', period: 'month' as const, price: { amountCents: 100, currency: 'USD' } }
    const store = new Store([
      record(1),
      record(2, { next: waiting, period: 'month', planId: 'pro', price: { amountCents: 700, currency: 'USD' } }),
      record(3, { state: 'pastDue' }),
      record(4, { state: 'ending' }),
      record(5, { state: 'ended' }),
      record(6, { periodEnd: null })
    ])

    const { subscriptions } = await new AdminBilling(store).search({ mode: 'test' })

    expect(subscriptions.map(({ nextPayment }) => nextPayment)).toEqual([
      { amountCents: 300, currency: 'USD', at: '2027-02-10T12:00:00.000Z' },
      { amountCents: 100, currency: 'USD', at: '2027-02-10T12:00:00.000Z' },
      null,
      null,
      null,
      { amountCents: 300, currency: 'USD', at: null }
    ])
    expect(subscriptions[1]?.next).toEqual(waiting)
  })

  it('takes the discount that still runs off the next payment, gives the page the discount without what it takes off, and leaves a waiting plan’s price whole', async () => {
    const running = { code: 'SPRING', kind: 'percent' as const, value: 25, paymentsLeft: 2, offCents: 75 }
    const waiting = { planId: 'plus', period: 'month' as const, price: { amountCents: 100, currency: 'USD' } }
    const store = new Store([record(1, { discount: running }), record(2, { discount: running, next: waiting })])

    const { subscriptions } = await new AdminBilling(store).search({ mode: 'test' })

    expect(subscriptions.map(({ nextPayment }) => nextPayment?.amountCents)).toEqual([225, 100])
    expect(subscriptions[0]?.discount).toEqual({ code: 'SPRING', kind: 'percent', value: 25, paymentsLeft: 2 })
  })

  it('takes a user of a search for an id when it is one, and else for a part of an email', async () => {
    const store = new Store()
    const billing = new AdminBilling(store)

    await billing.search({ mode: 'test', user: ANN.toUpperCase() })
    await billing.search({ mode: 'test', user: 'ann@exa' })
    await billing.searchPayments({ mode: 'test', user: ANN })

    expect(store.queries.map(({ query }) => query.user)).toEqual([{ id: ANN }, { email: 'ann@exa' }])
    expect(store.paymentQueries[0]?.query.user).toEqual({ id: ANN })
  })

  it('lists the payments with what the gateway charged, and says nothing of an amount it did not tell', async () => {
    const store = new Store([], [], undefined, [
      paymentRecord(1, { reason: 'first' }),
      paymentRecord(2, { result: 'failed', reason: null, amountCents: null, currency: null }),
      paymentRecord(3, { result: 'refunded', reason: null, amountCents: 300 }),
      paymentRecord(4, { amountCents: 5, currency: null, user: null })
    ])

    const list = await new AdminBilling(store).searchPayments({ mode: 'live' })

    expect(list.next).toBeNull()
    expect(list.payments.map(({ reason, result, amount }) => [reason, result, amount])).toEqual([
      ['first', 'paid', { amountCents: 300, currency: 'USD' }],
      [null, 'failed', null],
      [null, 'refunded', { amountCents: 300, currency: 'USD' }],
      ['renewal', 'paid', null]
    ])
    expect(list.payments[0]).toMatchObject({
      at: new Date(START.getTime() - 1000).toISOString(),
      mode: 'live',
      planId: 'plus'
    })
    expect(list.payments[3]?.user).toBeNull()
  })

  it('asks for the days from and to as whole days of UTC, a result, and the place after which a page starts', async () => {
    const store = new Store(
      [],
      [],
      undefined,
      Array.from({ length: BILLING_PAGE_SIZE + 1 }, (_each, index) => paymentRecord(index + 1))
    )

    const list = await new AdminBilling(store).searchPayments({
      mode: 'live',
      result: 'failed',
      from: '2027-01-01',
      to: '2027-01-31',
      after: { at: START.toISOString(), id: paymentRecord(1).id }
    })

    expect(store.paymentQueries[0]).toEqual({
      query: {
        mode: 'live',
        result: 'failed',
        from: new Date('2027-01-01T00:00:00.000Z'),
        until: new Date('2027-02-01T00:00:00.000Z'),
        after: { at: START, id: paymentRecord(1).id }
      },
      most: BILLING_PAGE_SIZE + 1
    })
    expect(list.payments).toHaveLength(BILLING_PAGE_SIZE)
    expect(list.next).toEqual({
      at: paymentRecord(BILLING_PAGE_SIZE).occurredAt.toISOString(),
      id: paymentRecord(BILLING_PAGE_SIZE).id
    })
  })
})

describe('the totals of the live mode (task 17.8)', () => {
  const held = (
    userId: string | null,
    state: HeldRecord['state'],
    period: HeldRecord['period'],
    amountCents: number,
    currency = 'USD',
    offCents = 0
  ): HeldRecord => ({
    userId,
    state,
    period,
    price: { amountCents, currency },
    discount: offCents === 0 ? null : { code: 'SPRING', kind: 'percent', value: 10, paymentsLeft: null, offCents }
  })

  it('counts the users who pay, the income of a month with a yearly price by a twelfth and the ending ones left out, and the failed renewals', () => {
    const totals = totalsOf([
      held('a', 'active', 'month', 300),
      held('b', 'active', 'year', 4200),
      held('c', 'ending', 'month', 700),
      held('d', 'pastDue', 'month', 700),
      held('e', 'ending', 'year', 1200)
    ])

    expect(totals).toEqual({
      payingUsers: 5,
      // 300 + 4200 / 12 + 700 (the renewal that failed is tried again, so it is expected); the two ending ones are not
      monthlyIncome: { amountCents: 1350, currency: 'USD' },
      failedOpen: 1
    })
  })

  it('takes the discount that still runs off the income, a yearly one by its twelfth, and counts a discounted user as paying', () => {
    const totals = totalsOf([
      held('a', 'active', 'month', 1000, 'USD', 250),
      held('b', 'active', 'year', 12000, 'USD', 2400),
      held('c', 'ending', 'month', 1000, 'USD', 250)
    ])

    expect(totals).toEqual({
      payingUsers: 3,
      // 1000 - 250 + (12000 - 2400) / 12; the ending one, discounted or not, is left out
      monthlyIncome: { amountCents: 1550, currency: 'USD' },
      failedOpen: 0
    })
  })

  it('rounds the twelfths once, at the end, and adds the prices in the service’s currency alone', () => {
    const totals = totalsOf([
      held('a', 'active', 'year', 1000),
      held('b', 'active', 'year', 1000),
      held('c', 'active', 'month', 100, 'EUR')
    ])

    expect(totals.monthlyIncome).toEqual({ amountCents: 167, currency: 'USD' })
  })

  it('counts a user once, leaves out an erased account’s subscription from the users, and is empty with none', () => {
    expect(
      totalsOf([
        held('a', 'active', 'month', 300),
        held('a', 'pastDue', 'month', 300),
        held(null, 'active', 'month', 300)
      ])
    ).toMatchObject({ payingUsers: 1, failedOpen: 1 })
    expect(totalsOf([])).toEqual({ payingUsers: 0, monthlyIncome: { amountCents: 0, currency: 'USD' }, failedOpen: 0 })
  })

  it('reads the live mode alone, whatever the page asks', async () => {
    const store = new Store([], [], undefined, [], [held('a', 'active', 'month', 300)])

    const totals = await new AdminBilling(store).totals()

    expect(store.heldAsks).toEqual(['live'])
    expect(totals.payingUsers).toBe(1)
  })
})

describe('the routes of the admins’ billing (task 17.8)', () => {
  const controller = new BillingAdminController(new AdminBilling(new Store([record(1)], [eventOf('evt_1')])))

  it('need billing.view and nothing else, for the list and for a user', () => {
    for (const name of ['search', 'payments', 'totals', 'ofUser'] as const) {
      expect(requiredOf(BillingAdminController, Reflect.get(BillingAdminController.prototype, name))).toEqual([
        PERMISSION.BillingView
      ])
    }
  })

  it('answer the searches, the totals and a user’s billing', async () => {
    expect((await controller.search({ mode: 'test' })).subscriptions).toHaveLength(1)
    expect((await controller.payments({ mode: 'test' })).payments).toEqual([])
    expect(await controller.totals()).toMatchObject({ payingUsers: 0 })
    expect((await controller.ofUser(ANN)).events).toHaveLength(1)
  })

  it('answers 404 for a user who is not there', async () => {
    const none = new BillingAdminController(new AdminBilling(new Store([], [], null)))

    await expect(none.ofUser(ANN)).rejects.toBeInstanceOf(NotFoundException)
  })
})
