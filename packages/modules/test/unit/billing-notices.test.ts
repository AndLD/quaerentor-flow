import { PLAN_END_CAUSE, PLAN_PERIOD } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { noticesOf } from '../../src/billing/application/billing-notices.js'
import { GATEWAY_EVENT } from '../../src/billing/application/payment-gateway.js'
import { END_REASON, type StoredSubscription } from '../../src/billing/application/subscription-rules.js'
import { ANN, DAY_MS, setup, START } from '../support/billing-setup.js'

const PAID = { kind: GATEWAY_EVENT.Paid, gatewayKind: 'subscription.paid' }
const toldOf = (
  before: StoredSubscription,
  after: StoredSubscription,
  event: Parameters<typeof noticesOf>[2] = PAID
): ReturnType<typeof noticesOf> => noticesOf(before, after, event)

const held = (overrides: Partial<StoredSubscription> = {}): StoredSubscription => ({
  id: '00000000-0000-4000-8000-000000000001',
  userId: ANN.id,
  gateway: 'fake',
  gatewaySubscriptionId: 'sub_1',
  gatewayCustomerId: 'cus_1',
  mode: 'live',
  priceId: '00000000-0000-4000-8000-0000000000c1',
  planId: 'plus',
  period: PLAN_PERIOD.Month,
  state: 'active',
  periodEnd: new Date('2027-02-10T12:00:00Z'),
  nextPriceId: null,
  lastEventAt: START,
  startedAt: START,
  endedAt: null,
  endReason: null,
  ...overrides
})

describe('what a change of a subscription tells the user (task 17.8)', () => {
  it('tells a failed renewal once for the period it is about, and not again while it is tried again', () => {
    const before = held()
    const failed = held({ state: 'pastDue' })

    const [first] = toldOf(before, failed)

    expect(first).toMatchObject({
      userId: ANN.id,
      notice: { kind: NOTIFICATION_KIND.PaymentFailed, params: { plan: 'plus', period: 'month' } }
    })
    expect(toldOf(failed, held({ state: 'pastDue', lastEventAt: new Date(START.getTime() + DAY_MS) }))).toEqual([])
    // Another failure a period later has another key
    const next = toldOf(held({ periodEnd: new Date('2027-03-10T12:00:00Z') }), failed)
    expect(next[0]?.notice.key).not.toBe(first?.notice.key)
  })

  it('tells a renewal: the same price paid for another period, also after a failed one', () => {
    const renewal = held({ periodEnd: new Date('2027-03-10T12:00:00Z') })

    expect(toldOf(held(), renewal)).toMatchObject([
      { notice: { kind: NOTIFICATION_KIND.PlanRenewed, params: { periodEnd: '2027-03-10T12:00:00.000Z' } } }
    ])
    expect(toldOf(held({ state: 'pastDue' }), renewal)).toMatchObject([
      { notice: { kind: NOTIFICATION_KIND.PlanRenewed } }
    ])
  })

  it.each([
    ['a change of plan', held({ priceId: '00000000-0000-4000-8000-0000000000c2', planId: 'pro' })],
    ['a period that moved by less than a period', held({ periodEnd: new Date('2027-02-20T12:00:00Z') })],
    ['a subscription that is ending', held({ state: 'ending', periodEnd: new Date('2027-03-10T12:00:00Z') })],
    ['a period the gateway did not tell', held({ periodEnd: null })]
  ])('tells no renewal for %s', (_name, after) => {
    expect(toldOf(held(), after).filter(({ notice }) => notice.kind === NOTIFICATION_KIND.PlanRenewed)).toEqual([])
  })

  it('tells no renewal for a plan the user changed, whose new price is in the record before the gateway moves the end', () => {
    const changed = held({ period: PLAN_PERIOD.Year, periodEnd: new Date('2027-02-10T12:00:00Z') })
    const after = held({ period: PLAN_PERIOD.Year, periodEnd: new Date('2028-01-10T12:00:00Z') })

    expect(toldOf(changed, after)).toEqual([])
  })

  it('tells no renewal for an event that only says the subscription changed, but one that the comparison made', () => {
    const renewal = held({ periodEnd: new Date('2027-03-10T12:00:00Z') })

    expect(toldOf(held(), renewal, { kind: GATEWAY_EVENT.Updated, gatewayKind: 'subscription.update' })).toEqual([])
    expect(toldOf(held(), renewal, { kind: GATEWAY_EVENT.Updated, gatewayKind: 'comparison' })).toHaveLength(1)
  })

  it('moves a year by a year, and a renewal of it is a renewal', () => {
    const before = held({ period: PLAN_PERIOD.Year, periodEnd: new Date('2027-06-01T00:00:00Z') })
    const after = held({ period: PLAN_PERIOD.Year, periodEnd: new Date('2028-06-01T00:00:00Z') })

    expect(toldOf(before, after)).toHaveLength(1)
  })

  it.each([
    [
      'the tries of a failed renewal ran out',
      held({ state: 'pastDue' }),
      END_REASON.Gateway,
      PLAN_END_CAUSE.PaymentFailed
    ],
    ['the cancellation reached its end', held({ state: 'ending' }), END_REASON.Gateway, PLAN_END_CAUSE.Cancelled],
    ['a refund ended it', held(), END_REASON.Refund, PLAN_END_CAUSE.Refund],
    ['a dispute ended it', held(), END_REASON.Dispute, PLAN_END_CAUSE.Dispute],
    ['the gateway ended it with no reason', held(), END_REASON.Gateway, PLAN_END_CAUSE.Other]
  ])('tells the end of the paid plan when %s', (_name, before, endReason, cause) => {
    const after = held({ state: 'ended', endedAt: START, endReason })

    expect(toldOf(before, after)).toEqual([
      {
        userId: ANN.id,
        notice: {
          kind: NOTIFICATION_KIND.PlanEnded,
          params: { plan: 'plus', cause },
          key: `billing-plan-ended-${before.id}`
        }
      }
    ])
  })

  it.each([END_REASON.Deletion, END_REASON.Duplicate])(
    'tells nothing of an end the user asked for or did not feel (%s)',
    (endReason) => {
      expect(toldOf(held(), held({ state: 'ended', endedAt: START, endReason }))).toEqual([])
    }
  )

  it('tells nothing for an account that is erased, and nothing for a change that moves nothing they tell', () => {
    expect(toldOf(held({ userId: null }), held({ userId: null, state: 'pastDue' }))).toEqual([])
    expect(toldOf(held(), held({ state: 'ending' }))).toEqual([])
    expect(toldOf(held(), held({ nextPriceId: '00000000-0000-4000-8000-0000000000c3' }))).toEqual([])
  })
})

describe('the notices of the events, once each (task 17.8)', () => {
  it('tells a failed renewal, then the renewal that mends it, and the first payment and a replayed webhook tell nothing more', async () => {
    const { fake, told, deliver, buy } = setup()
    const id = await buy()
    expect(told.notices).toEqual([])

    const failing = fake.happen(id, GATEWAY_EVENT.PaymentFailed)
    await deliver(failing)
    // The same delivery again, and the same event made again with the state it already has
    await deliver(failing)
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed])
    expect(told.notices[0]).toMatchObject({ userId: ANN.id, notice: { params: { plan: 'plus' } } })

    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed, NOTIFICATION_KIND.PlanRenewed])
  })

  it('tells nobody of a test payment: the test store is given no notifier, through a failed renewal, a renewal and an end (task 17.15)', async () => {
    const { fake, told, deliver, buy, store } = setup({ mode: 'test', telling: false })
    const id = await buy()

    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))
    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))
    await deliver(fake.happen(id, GATEWAY_EVENT.Ended))

    expect(told.notices).toEqual([])
    expect(store.payments.map(({ mode }) => mode)).toEqual(['test', 'test', 'test'])
  })

  it('names the code of the discount a renewal was taken under (task 17.5), and none when the subscription runs under none', async () => {
    const { fake, store, told, deliver, buy } = setup()
    const id = await buy()
    const [held] = await store.heldBy(ANN.id)
    expect(held?.id).toBeDefined()
    store.discountCodes.set(held?.id ?? '', 'SPRING')

    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))
    store.discountCodes.clear()
    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))

    expect(told.notices.map(({ notice }) => notice.params?.['discount'])).toEqual(['SPRING', undefined])
  })

  it('tells a renewal of an active plan, and the end when the tries run out', async () => {
    const { fake, told, deliver, buy } = setup()
    const id = await buy()

    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))
    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))
    await deliver(fake.happen(id, GATEWAY_EVENT.Ended))

    expect(told.kinds()).toEqual([
      NOTIFICATION_KIND.PlanRenewed,
      NOTIFICATION_KIND.PaymentFailed,
      NOTIFICATION_KIND.PlanEnded
    ])
    expect(told.notices[2]?.notice.params).toEqual({ plan: 'plus', cause: PLAN_END_CAUSE.PaymentFailed })
  })

  it('marks an event handled before its notice is told, so a reader that waits for the mark only finds the notice later (I-262)', async () => {
    const { fake, store, told, deliver, buy } = setup()
    const id = await buy()
    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))
    const release = told.hold()

    const handling = deliver(fake.happen(id, GATEWAY_EVENT.Ended))
    // What the integration test waited for: no event is left unhandled
    while ([...store.events.values()].some(({ handledAt }) => handledAt === null)) await Promise.resolve()

    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed])
    release()
    await handling
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed, NOTIFICATION_KIND.PlanEnded])
  })

  it('tells the end of a cancellation once it reaches its end, and of a refund at once', async () => {
    const { fake, told, deliver, buy } = setup()
    const id = await buy()
    await deliver(fake.happen(id, GATEWAY_EVENT.Cancelled))
    expect(told.notices).toEqual([])

    await deliver(fake.happen(id, GATEWAY_EVENT.Ended))

    expect(told.notices.map(({ notice }) => notice.params)).toEqual([{ plan: 'plus', cause: PLAN_END_CAUSE.Cancelled }])
    const second = setup()
    const refunded = await second.buy('pro', PLAN_PERIOD.Year)
    await second.deliver(second.fake.happen(refunded, GATEWAY_EVENT.Refunded))
    expect(second.told.notices.map(({ notice }) => notice.params)).toEqual([
      { plan: 'pro', cause: PLAN_END_CAUSE.Refund }
    ])
  })

  it('tells a late webhook nothing, and a repair that comes after the webhook did nothing twice', async () => {
    const { fake, told, deliver, buy } = setup()
    const id = await buy()
    const early = new Date(START.getTime() - DAY_MS)
    const failing = fake.happen(id, GATEWAY_EVENT.PaymentFailed)
    await deliver(failing)
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed])

    // A delivery made before the failure, and handled after it, is older than what the service knows
    const late = await deliver(fake.happen(id, GATEWAY_EVENT.Paid, early))
    // The comparison reads the subscription as it is and brings it to the state it already has
    const repair = await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed, new Date(START.getTime() + 1000)))

    expect(late).toBe('older')
    expect(repair).toBe('applied')
    expect(told.kinds()).toEqual([NOTIFICATION_KIND.PaymentFailed])
  })

  it('tells nothing to an account that is being deleted, whose plan the gateway ends meanwhile', async () => {
    const { fake, store, told, deliver, buy } = setup()
    const id = await buy()
    store.deleting.add(ANN.id)

    await deliver(fake.happen(id, GATEWAY_EVENT.Ended))

    expect(told.notices).toEqual([])
  })

  it('does not fail the change when the notifier does: the payment is kept and the miss is written', async () => {
    const { fake, store, told, warnings, deliver, buy } = setup()
    const id = await buy()
    told.fails = true

    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))

    expect([...store.subscriptions.values()][0]?.state).toBe('pastDue')
    expect(warnings.some((message) => message.includes('account.payment_failed'))).toBe(true)
  })
})
