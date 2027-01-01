import { NotFoundException } from '@nestjs/common'
import { BILLING_EVENTS_SHOWN, BILLING_PAGE_SIZE, PERMISSION } from '@quaerentor/contracts'
import { requiredOf } from '../../src/access/interfaces/permitted.guard.js'
import {
  AdminBilling,
  type AdminBillingStore,
  type EventRecord,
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
  readonly eventAsks: { of: readonly { gateway: string; gatewaySubscriptionId: string }[]; most: number }[] = []
  constructor(
    private readonly subscriptions: readonly SubscriptionRecord[] = [],
    private readonly events: readonly EventRecord[] = [],
    private readonly user_: { id: string; email: string | null; plan: string } | null = {
      id: ANN,
      email: 'ann@example.com',
      plan: 'plus'
    }
  ) {}

  search(query: SubscriptionQuery, most: number): Promise<readonly SubscriptionRecord[]> {
    this.queries.push({ query, most })
    return Promise.resolve(this.subscriptions.slice(0, most))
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

    const list = await new AdminBilling(store).search({ mode: 'live', state: 'pastDue', email: 'ann@' })

    expect(store.queries).toEqual([
      { query: { mode: 'live', state: 'pastDue', email: 'ann@' }, most: BILLING_PAGE_SIZE + 1 }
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

describe('the routes of the admins’ billing (task 17.8)', () => {
  const controller = new BillingAdminController(new AdminBilling(new Store([record(1)], [eventOf('evt_1')])))

  it('need billing.view and nothing else, for the list and for a user', () => {
    for (const name of ['search', 'ofUser'] as const) {
      expect(requiredOf(BillingAdminController, Reflect.get(BillingAdminController.prototype, name))).toEqual([
        PERMISSION.BillingView
      ])
    }
  })

  it('answer the search and a user’s billing', async () => {
    expect((await controller.search({ mode: 'test' })).subscriptions).toHaveLength(1)
    expect((await controller.ofUser(ANN)).events).toHaveLength(1)
  })

  it('answers 404 for a user who is not there', async () => {
    const none = new BillingAdminController(new AdminBilling(new Store([], [], null)))

    await expect(none.ofUser(ANN)).rejects.toBeInstanceOf(NotFoundException)
  })
})
