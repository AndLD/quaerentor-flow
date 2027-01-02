import { PLAN_PERIOD } from '@quaerentor/contracts'
import { PAYMENT_REASON, PAYMENT_RESULT, paymentOf } from '../../src/billing/application/billing-payments.js'
import { GATEWAY_EVENT, type GatewayEvent } from '../../src/billing/application/payment-gateway.js'
import type { StoredSubscription } from '../../src/billing/application/subscription-rules.js'
import { paymentOfEvent } from '../../src/billing/infrastructure/creem-words.js'
import { ANN, setup, START } from '../support/billing-setup.js'

// The payments the gateway told of (task 17.8): one row for each event that is a payment's, with what the gateway says was charged and never the price
// of a plan, and what the payment was for.

const sub = (rest: Partial<StoredSubscription> = {}): StoredSubscription => ({
  id: '00000000-0000-4000-8000-000000000001',
  userId: ANN.id,
  gateway: 'fake',
  gatewaySubscriptionId: 'sub_1',
  gatewayCustomerId: 'cus_1',
  mode: 'test',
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
  ...rest
})

const event = (rest: Partial<GatewayEvent> = {}): GatewayEvent => ({
  id: 'evt_1',
  kind: GATEWAY_EVENT.Paid,
  gatewayKind: 'subscription.paid',
  occurredAt: START,
  mode: 'test',
  subscription: {
    subscriptionId: 'sub_1',
    customerId: 'cus_1',
    plan: { planId: 'plus', period: PLAN_PERIOD.Month },
    state: 'active',
    periodEnd: null,
    checkoutId: null,
    testOffer: null,
    mode: 'test'
  },
  payment: { amountCents: 300, currency: 'USD', transactionId: 'tran_1' },
  ...rest
})

describe('the payment an event is about (task 17.8)', () => {
  it('is the first payment of a subscription that the event makes, at what the gateway charged', () => {
    expect(paymentOf(event(), null, sub(), 'fake', 'p1')).toEqual({
      id: 'p1',
      gateway: 'fake',
      eventId: 'evt_1',
      gatewaySubscriptionId: 'sub_1',
      userId: ANN.id,
      mode: 'test',
      result: PAYMENT_RESULT.Paid,
      reason: PAYMENT_REASON.First,
      transactionId: 'tran_1',
      amountCents: 300,
      currency: 'USD',
      planId: 'plus',
      period: 'month',
      occurredAt: START
    })
  })

  it('is a renewal when the end of the paid period moved by a period, and else the difference a bigger plan charged', () => {
    const renewal = sub({ periodEnd: new Date('2027-03-10T12:00:00Z') })
    const elsewhere = sub({ periodEnd: new Date('2027-02-12T12:00:00Z'), planId: 'pro' })

    expect(paymentOf(event(), sub(), renewal, 'fake', 'p')?.reason).toBe(PAYMENT_REASON.Renewal)
    expect(paymentOf(event(), sub(), elsewhere, 'fake', 'p')?.reason).toBe(PAYMENT_REASON.Difference)
  })

  it('says nothing is known of the amount the event does not tell, and puts the price of the plan nowhere', () => {
    const silent = event({ payment: { amountCents: null, currency: null } })

    expect(paymentOf(silent, null, sub(), 'fake', 'p')).toMatchObject({
      amountCents: null,
      currency: null,
      transactionId: null
    })
  })

  it.each([
    [GATEWAY_EVENT.PaymentFailed, PAYMENT_RESULT.Failed],
    [GATEWAY_EVENT.Refunded, PAYMENT_RESULT.Refunded],
    [GATEWAY_EVENT.Disputed, PAYMENT_RESULT.Disputed]
  ])('has no reason for a %s payment, which is no payment taken', (kind, result) => {
    expect(paymentOf(event({ kind }), sub(), sub(), 'fake', 'p')).toMatchObject({ result, reason: null })
  })

  it.each([GATEWAY_EVENT.Cancelled, GATEWAY_EVENT.Ended, GATEWAY_EVENT.Updated, GATEWAY_EVENT.Other])(
    'is none for an event of the kind %s',
    (kind) => {
      expect(paymentOf(event({ kind }), sub(), sub(), 'fake', 'p')).toBeNull()
    }
  )

  it('is none for an event that names no payment, as the comparison’s repairs do, or no subscription', () => {
    const repair: GatewayEvent = { ...event({ gatewayKind: 'comparison' }) }
    delete (repair as { payment?: unknown }).payment

    expect(paymentOf(repair, sub(), sub(), 'fake', 'p')).toBeNull()
    expect(paymentOf(event({ payment: null }), sub(), sub(), 'fake', 'p')).toBeNull()
    expect(paymentOf(event({ subscription: null }), sub(), sub(), 'fake', 'p')).toBeNull()
  })
})

describe('the payments of the events through the subscriptions (task 17.8)', () => {
  it('keeps one row for the first payment, a renewal, a failed renewal and a refund, each at what the gateway charged', async () => {
    const { fake, store, deliver, buy } = setup()
    const id = await buy()
    await deliver(fake.happen(id, GATEWAY_EVENT.Paid))
    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))
    await deliver(fake.happen(id, GATEWAY_EVENT.Refunded))

    expect(
      store.payments.map(({ result, reason, amountCents, planId }) => [result, reason, amountCents, planId])
    ).toEqual([
      ['paid', 'first', 300, 'plus'],
      ['paid', 'renewal', 300, 'plus'],
      ['failed', null, null, 'plus'],
      ['refunded', null, 300, 'plus']
    ])
    expect(
      store.payments.every(({ userId, gatewaySubscriptionId }) => userId === ANN.id && gatewaySubscriptionId === id)
    ).toBe(true)
  })

  it('keeps a payment once, whatever the gateway repeats, and none for what no payment is', async () => {
    const { fake, store, deliver, buy } = setup()
    const id = await buy()
    const renewal = fake.happen(id, GATEWAY_EVENT.Paid)

    await deliver(renewal)
    await deliver(renewal)
    await deliver(fake.happen(id, GATEWAY_EVENT.Cancelled))

    expect(store.payments.map(({ reason }) => reason)).toEqual(['first', 'renewal'])
  })

  it('keeps the payment when the notifier is down, since the notice is no part of the handling', async () => {
    const { fake, store, deliver, buy, told } = setup()
    const id = await buy()
    told.fails = true
    const before = store.payments.length

    await deliver(fake.happen(id, GATEWAY_EVENT.PaymentFailed))

    expect(store.payments.length).toBe(before + 1)
  })
})

describe('what Creem says was charged (task 17.8, NOT RECORDED: from the documentation until 17.15)', () => {
  it('reads a payment taken from the order of a checkout and from the last transaction of a subscription', () => {
    expect(
      paymentOfEvent(
        'checkout.completed',
        { order: { amount: 300, currency: 'USD', transaction: 'tran_a' } },
        GATEWAY_EVENT.Paid
      )
    ).toEqual({ amountCents: 300, currency: 'USD', transactionId: 'tran_a' })
    expect(
      paymentOfEvent(
        'subscription.paid',
        {
          last_transaction_id: 'tran_b',
          last_transaction: { id: 'tran_b', amount: 700, amount_paid: 600, currency: 'USD' }
        },
        GATEWAY_EVENT.Paid
      )
    ).toEqual({ amountCents: 600, currency: 'USD', transactionId: 'tran_b' })
  })

  it('takes the amount actually paid over the amount, a transaction’s own id when the object gives none apart, and a reference given as an object', () => {
    expect(
      paymentOfEvent(
        'subscription.paid',
        { last_transaction: { id: 'tran_c', amount: 700, currency: 'USD' } },
        GATEWAY_EVENT.Paid
      )
    ).toEqual({ amountCents: 700, currency: 'USD', transactionId: 'tran_c' })
    expect(
      paymentOfEvent(
        'checkout.completed',
        { order: { amount: 5, currency: 'USD', transaction: { id: 'tran_d' } } },
        GATEWAY_EVENT.Paid
      )
    ).toMatchObject({ transactionId: 'tran_d' })
  })

  it('says it does not know what an event does not tell, and never takes the price of a product in its place', () => {
    const product = { price: 999, currency: 'USD' }

    expect(paymentOfEvent('subscription.paid', { product }, GATEWAY_EVENT.Paid)).toEqual({
      amountCents: null,
      currency: null,
      transactionId: null
    })
    expect(paymentOfEvent('checkout.completed', { product, order: 'an id' }, GATEWAY_EVENT.Paid)).toMatchObject({
      amountCents: null
    })
    expect(paymentOfEvent('subscription.past_due', { product }, GATEWAY_EVENT.PaymentFailed)).toEqual({
      amountCents: null,
      currency: null,
      transactionId: null
    })
  })

  it('reads a refund and a dispute by their own amounts and the transaction they are about', () => {
    expect(
      paymentOfEvent(
        'refund.created',
        { id: 'ref_1', refund_amount: 300, refund_currency: 'USD', transaction: { id: 'tran_a' } },
        GATEWAY_EVENT.Refunded
      )
    ).toEqual({ amountCents: 300, currency: 'USD', transactionId: 'tran_a' })
    expect(
      paymentOfEvent('dispute.created', { id: 'disp_1', amount: 300, currency: 'USD' }, GATEWAY_EVENT.Disputed)
    ).toEqual({
      amountCents: 300,
      currency: 'USD',
      transactionId: 'disp_1'
    })
    expect(paymentOfEvent('refund.created', { id: 5 }, GATEWAY_EVENT.Refunded)).toMatchObject({
      amountCents: null,
      transactionId: null
    })
  })

  it('says nothing of an event that is no payment', () => {
    for (const kind of [GATEWAY_EVENT.Updated, GATEWAY_EVENT.Cancelled, GATEWAY_EVENT.Ended, GATEWAY_EVENT.Other]) {
      expect(paymentOfEvent('subscription.update', {}, kind)).toBeNull()
    }
  })
})
