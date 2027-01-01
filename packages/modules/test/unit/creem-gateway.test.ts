import { PAYMENT_MODE, PLAN_PERIOD, SUBSCRIPTION_STATE } from '@quaerentor/contracts'
import { createHmac } from 'node:crypto'
import { EventRefused, GATEWAY_EVENT, GatewayRefused } from '../../src/billing/application/payment-gateway.js'
import { createPaymentGateways } from '../../src/billing/infrastructure/create-payment-gateway.js'
import { CREEM_API_URL, CreemGateway } from '../../src/billing/infrastructure/creem-gateway.js'
import { kindOfEvent, modeOf, planOfProductKey, productKeyOf } from '../../src/billing/infrastructure/creem-words.js'
import { FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { NoPaymentGateway } from '../../src/billing/infrastructure/no-payment-gateway.js'
import { CreemStub } from '../support/creem-stub.js'

// What is Creem's alone, beside the shared contract (payment-gateway-contract.test.ts). The shapes are those of the documentation, not recorded.

const SECRET = 'whsec_creem'
const NOW = new Date('2027-01-10T12:00:00Z')

function creem(stub = new CreemStub(SECRET, () => NOW)): { gateway: CreemGateway; stub: CreemStub } {
  return {
    gateway: new CreemGateway(
      { environment: PAYMENT_MODE.Test, apiKey: 'creem_test_key', webhookSecret: SECRET, apiUrl: 'https://creem.stub' },
      stub.send
    ),
    stub
  }
}

const signed = (object: unknown, eventType: string): { body: Buffer; headers: Record<string, string> } => {
  const body = Buffer.from(JSON.stringify({ id: 'evt_1', eventType, created_at: NOW.getTime(), object }))
  return { body, headers: { 'creem-signature': createHmac('sha256', SECRET).update(body).digest('hex') } }
}

describe("Creem's adapter (task 17.3)", () => {
  it('names a product by the key 17.1 fixed, and reads no plan from a key the service does not sell', () => {
    expect(productKeyOf({ planId: 'plus', period: PLAN_PERIOD.Month })).toBe('plus-monthly')
    expect(productKeyOf({ planId: 'pro', period: PLAN_PERIOD.Year })).toBe('pro-yearly')
    expect(planOfProductKey('pro-yearly')).toEqual({ planId: 'pro', period: PLAN_PERIOD.Year })
    for (const key of ['test-daily-small', 'plus', '', null, undefined, 'Plus-monthly'])
      expect(planOfProductKey(key)).toBeNull()
  })

  it('takes the kinds of event it acts on, and any other as nothing to do', () => {
    expect(kindOfEvent('subscription.expired')).toBe(GATEWAY_EVENT.PaymentFailed)
    expect(kindOfEvent('subscription.unpaid')).toBe(GATEWAY_EVENT.Ended)
    expect(kindOfEvent('subscription.paused')).toBe(GATEWAY_EVENT.Ended)
    expect(kindOfEvent('subscription.trialing')).toBe(GATEWAY_EVENT.Other)
    expect(kindOfEvent('credits.granted')).toBe(GATEWAY_EVENT.Other)
  })

  it('reads the mode of an object, and the environment when it has none', () => {
    expect(modeOf('test', PAYMENT_MODE.Live)).toBe(PAYMENT_MODE.Test)
    expect(modeOf('prod', PAYMENT_MODE.Test)).toBe(PAYMENT_MODE.Live)
    expect(modeOf(undefined, PAYMENT_MODE.Live)).toBe(PAYMENT_MODE.Live)
  })

  it('answers at the address of its environment, with the key in its header', async () => {
    const calls: { url: string; key: string | null }[] = []
    const gateway = new CreemGateway(
      { environment: PAYMENT_MODE.Test, apiKey: 'k', webhookSecret: SECRET },
      (input, init) => {
        calls.push({ url: input as string, key: new Headers(init?.headers).get('x-api-key') })
        return Promise.resolve(new Response('{"message":"nope"}', { status: 404 }))
      }
    )

    expect(await gateway.readSubscription('sub_1')).toBeNull()
    expect(calls).toEqual([{ url: `${CREEM_API_URL.test}/v1/subscriptions?subscription_id=sub_1`, key: 'k' }])
    expect(CREEM_API_URL.live).toBe('https://api.creem.io')
  })

  it('lists the subscriptions of the store over every page, and never a part of the list', async () => {
    const { gateway, stub } = creem()
    for (const id of ['sub_a', 'sub_b', 'sub_c']) {
      stub.subscriptions.set(id, { id, object: 'subscription' } as never)
    }
    stub.transactionsPerPage = 2

    expect((await gateway.subscriptionIds()).toSorted()).toEqual(['sub_a', 'sub_b', 'sub_c'])
    expect(stub.calls.filter(({ path }) => path.startsWith('/v1/subscriptions/search'))).toHaveLength(2)

    stub.failListPage = 2
    await expect(gateway.subscriptionIds()).rejects.toBeInstanceOf(GatewayRefused)
  })

  it('refuses a list that is not a page of transactions, and one that never ends', async () => {
    const answer = (body: unknown): CreemGateway =>
      new CreemGateway({ environment: PAYMENT_MODE.Test, apiKey: 'k', webhookSecret: SECRET }, () =>
        Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
      )

    for (const read of ['subscriptionIds', 'paymentLosses'] as const) {
      await expect(answer({ items: [] })[read]()).rejects.toBeInstanceOf(GatewayRefused)
      await expect(answer({ items: [], pagination: { next_page: 2 } })[read]()).rejects.toThrow('longer')
    }
  })

  it('finds the subscriptions whose payment was refunded or charged back in its transactions, a dispute over a refund, and no partial refund', async () => {
    const { gateway, stub } = creem()
    for (const id of ['sub_a', 'sub_b', 'sub_c', 'sub_d']) {
      stub.subscriptions.set(id, { id, object: 'subscription' } as never)
    }
    stub.transactionStatus.set('sub_a', 'refunded')
    stub.transactionStatus.set('sub_b', 'chargedBack')
    stub.transactionStatus.set('sub_c', 'partialRefund')
    stub.transactionsPerPage = 2

    expect(await gateway.paymentLosses()).toEqual(
      new Map([
        ['sub_a', 'refunded'],
        ['sub_b', 'disputed']
      ])
    )

    stub.failListPage = 2
    await expect(gateway.paymentLosses()).rejects.toBeInstanceOf(GatewayRefused)
  })

  it('says the store it speaks to by its environment', () => {
    expect(creem().gateway.mode).toBe(PAYMENT_MODE.Test)
    expect(new NoPaymentGateway().mode).toBeNull()
  })

  it('knows a price when the store sells that product at that amount, and refuses another with what to change first', async () => {
    const { gateway } = creem()
    const price = { priceId: 'p1', planId: 'plus', period: PLAN_PERIOD.Month, amountCents: 300, currency: 'USD' }

    expect(await gateway.makePrice(price)).toEqual({ gateway: 'creem-test', gatewayPriceId: 'prod_plus_monthly' })
    await expect(gateway.makePrice({ ...price, amountCents: 400 })).rejects.toThrow('creem.catalog.json')
    await expect(gateway.makePrice({ ...price, planId: 'gold' })).rejects.toThrow('no product gold-monthly')
  })

  it('sends the checkout with the service’s id as the request id and in the metadata, and the buyer’s email', async () => {
    const { gateway, stub } = creem()

    await gateway.startCheckout({
      checkoutId: 'c1',
      planId: 'pro',
      period: PLAN_PERIOD.Year,
      amountCents: 4200,
      currency: 'USD',
      email: 'ann@example.com',
      returnUrl: 'https://quaerentor.test/plans',
      testOffer: null
    })

    expect(stub.calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/v1/checkouts',
      body: {
        request_id: 'c1',
        product_id: 'prod_pro_yearly',
        customer: { email: 'ann@example.com' },
        success_url: 'https://quaerentor.test/plans',
        metadata: { checkoutId: 'c1' }
      }
    })
  })

  it('tells what Creem refused, a failure to reach it, and an answer that is not JSON, as GatewayRefused', async () => {
    const { gateway, stub } = creem()
    stub.failNext = { status: 402, message: 'subscription_change_payment_declined' }
    await expect(gateway.readSubscription('x')).rejects.toThrow('402: subscription_change_payment_declined')

    const unreachable = new CreemGateway({ environment: PAYMENT_MODE.Test, apiKey: 'k', webhookSecret: SECRET }, () =>
      Promise.reject(new Error('ECONNREFUSED'))
    )
    await expect(unreachable.readSubscription('x')).rejects.toBeInstanceOf(GatewayRefused)
    const silent = new CreemGateway({ environment: PAYMENT_MODE.Test, apiKey: 'k', webhookSecret: SECRET }, () =>
      Promise.resolve(new Response('<html>', { status: 200 }))
    )
    await expect(silent.readSubscription('x')).rejects.toThrow('no JSON')
    const odd = new CreemGateway({ environment: PAYMENT_MODE.Test, apiKey: 'k', webhookSecret: SECRET }, () =>
      Promise.resolve(new Response('{"what":1}', { status: 200 }))
    )
    await expect(odd.cancel('x', 'now')).rejects.toThrow('not a subscription')
    await expect(odd.customerPage('cus_1', 'sub_1')).rejects.toThrow("not the customer's page")
  })

  it('asks for the changes and the cancellations in Creem’s words', async () => {
    const { gateway, stub } = creem()
    await gateway.startCheckout({
      checkoutId: 'c2',
      planId: 'plus',
      period: PLAN_PERIOD.Month,
      amountCents: 300,
      currency: 'USD',
      email: 'ann@example.com',
      returnUrl: 'https://quaerentor.test/plans',
      testOffer: null
    })
    const { body, headers } = stub.pay('c2')
    const subscriptionId = gateway.readEvent(body, headers).subscription?.subscriptionId ?? ''

    const priced = { currency: 'USD', period: PLAN_PERIOD.Month }
    await gateway.changePlan(subscriptionId, { ...priced, planId: 'pro', amountCents: 700 }, 'difference')
    await gateway.changePlan(subscriptionId, { ...priced, planId: 'plus', amountCents: 300 }, 'none')
    await expect(
      gateway.changePlan(subscriptionId, { ...priced, planId: 'pro', amountCents: 600 }, 'difference')
    ).rejects.toThrow('not the one the service shows')
    await gateway.cancel(subscriptionId, 'periodEnd')

    expect(
      stub.calls
        .filter(({ method }) => method === 'POST')
        .map(({ body: sent }) => sent)
        .slice(1)
    ).toEqual([
      { product_id: 'prod_pro_monthly', update_behavior: 'proration-charge-immediately' },
      { product_id: 'prod_plus_monthly', update_behavior: 'proration-none' },
      { mode: 'scheduled', onExecute: 'cancel' }
    ])
  })

  it('refuses a body that is not JSON or not an event even when signed, and any call while no secret is set', () => {
    const { gateway } = creem()
    const text = Buffer.from('not json')
    const sign = (body: Buffer): Record<string, string> => ({
      'creem-signature': createHmac('sha256', SECRET).update(body).digest('hex')
    })

    expect(() => gateway.readEvent(text, sign(text))).toThrow('not JSON')
    const other = Buffer.from('{"hello":"world"}')
    expect(() => gateway.readEvent(other, sign(other))).toThrow('not an event')
    const unset = new CreemGateway({ environment: PAYMENT_MODE.Test, apiKey: 'k', webhookSecret: '' })
    expect(() => unset.readEvent(text, sign(text))).toThrow(EventRefused)
  })

  it('reads a subscription event whose product is an id alone with no plan, and one that concerns no subscription with none', () => {
    const { gateway } = creem()

    const bare = gateway.readEvent(
      ...(Object.values(
        signed(
          { id: 'sub_1', status: 'past_due', product: 'prod_x', customer: 'cust_1', mode: 'test' },
          'subscription.update'
        )
      ) as [Buffer, Record<string, string>])
    )
    expect(bare.subscription).toMatchObject({
      subscriptionId: 'sub_1',
      plan: null,
      state: SUBSCRIPTION_STATE.PastDue,
      customerId: 'cust_1',
      checkoutId: null
    })
    const order = gateway.readEvent(
      ...(Object.values(signed({ id: 'ch_1', object: 'checkout', order: {}, mode: 'test' }, 'checkout.completed')) as [
        Buffer,
        Record<string, string>
      ])
    )
    expect(order.subscription).toBeNull()
    const broken = gateway.readEvent(
      ...(Object.values(signed({ status: 'active' }, 'subscription.paid')) as [Buffer, Record<string, string>])
    )
    expect(broken.subscription).toBeNull()
  })
})

describe('the gateways of a deployment (tasks 17.3, 17.15)', () => {
  const NONE = {
    CREEM_LIVE_API_KEY: '',
    CREEM_LIVE_WEBHOOK_SECRET: '',
    CREEM_TEST_API_KEY: '',
    CREEM_TEST_WEBHOOK_SECRET: ''
  }
  const LIVE = { CREEM_LIVE_API_KEY: 'creem_live1', CREEM_LIVE_WEBHOOK_SECRET: 'whsec_live' }
  const TEST = { CREEM_TEST_API_KEY: 'creem_test_1', CREEM_TEST_WEBHOOK_SECRET: 'whsec_test' }

  it('is Creem for each store with both of its values, none with neither, and refused with one alone', () => {
    const none = createPaymentGateways(NONE)
    expect(none.live).toBeInstanceOf(NoPaymentGateway)
    expect(none.test).toBeInstanceOf(NoPaymentGateway)
    const both = createPaymentGateways({ ...NONE, ...LIVE, ...TEST })
    expect([both.live.name, both.test.name]).toEqual(['creem', 'creem-test'])
    expect(both.live).toBeInstanceOf(CreemGateway)
    // The test store alone: the page of test payments works, and nothing is sold
    const testAlone = createPaymentGateways({ ...NONE, ...TEST })
    expect(testAlone.live).toBeInstanceOf(NoPaymentGateway)
    expect(testAlone.test.name).toBe('creem-test')
    expect(() => createPaymentGateways({ ...NONE, CREEM_LIVE_API_KEY: 'creem_live1' })).toThrow(
      'CREEM_LIVE_API_KEY and CREEM_LIVE_WEBHOOK_SECRET are set together'
    )
    expect(() => createPaymentGateways({ ...NONE, CREEM_TEST_WEBHOOK_SECRET: 'whsec_test' })).toThrow(
      'CREEM_TEST_API_KEY and CREEM_TEST_WEBHOOK_SECRET are set together'
    )
  })

  it('refuses a key of the test store in the live store’s place and the other way round, and one secret for both', () => {
    expect(() => createPaymentGateways({ ...NONE, ...LIVE, CREEM_LIVE_API_KEY: 'creem_test_1' })).toThrow(
      'CREEM_LIVE_API_KEY holds a key of the test store'
    )
    expect(() => createPaymentGateways({ ...NONE, ...TEST, CREEM_TEST_API_KEY: 'creem_live1' })).toThrow(
      'CREEM_TEST_API_KEY holds a key of the live store'
    )
    expect(() => createPaymentGateways({ ...NONE, ...LIVE, ...TEST, CREEM_TEST_WEBHOOK_SECRET: 'whsec_live' })).toThrow(
      'are the same'
    )
  })

  it('points a store at another address only where a test names one', async () => {
    const calls: string[] = []
    const original = globalThis.fetch
    globalThis.fetch = (input) => {
      calls.push(input instanceof Request ? input.url : input.toString())
      return Promise.resolve(new Response('{}', { status: 404 }))
    }
    try {
      const { test } = createPaymentGateways({ ...NONE, ...TEST, CREEM_TEST_API_URL: 'https://creem.stand-in' })
      expect(await test.readSubscription('sub_1')).toBeNull()
    } finally {
      globalThis.fetch = original
    }
    expect(calls).toEqual(['https://creem.stand-in/v1/subscriptions?subscription_id=sub_1'])
  })

  it('with none, makes no price, sells nothing and takes no call', async () => {
    const none = new NoPaymentGateway()

    expect(await none.makePrice()).toBeNull()
    await expect(none.startCheckout()).rejects.toBeInstanceOf(GatewayRefused)
    await expect(none.changePlan()).rejects.toBeInstanceOf(GatewayRefused)
    await expect(none.cancel()).rejects.toBeInstanceOf(GatewayRefused)
    await expect(none.readSubscription()).rejects.toBeInstanceOf(GatewayRefused)
    await expect(none.testEvent()).rejects.toBeInstanceOf(GatewayRefused)
    await expect(none.customerPage()).rejects.toBeInstanceOf(GatewayRefused)
    await expect(none.subscriptionIds()).rejects.toBeInstanceOf(GatewayRefused)
    await expect(none.paymentLosses()).rejects.toBeInstanceOf(GatewayRefused)
    expect(() => none.readEvent()).toThrow(EventRefused)
  })
})

describe('the edges of Creem’s words (task 17.3)', () => {
  const read = (object: unknown, eventType: string): ReturnType<CreemGateway['readEvent']> => {
    const { body, headers } = signed(object, eventType)
    return creem().gateway.readEvent(body, headers)
  }

  it('reads a subscription with no customer, no product, no status, no mode and a date that is none', () => {
    const event = read({ id: 'sub_2', current_period_end_date: 'not a date', customer: null }, 'subscription.update')

    expect(event.mode).toBe(PAYMENT_MODE.Test)
    expect(event.subscription).toEqual({
      subscriptionId: 'sub_2',
      customerId: null,
      plan: null,
      state: SUBSCRIPTION_STATE.Active,
      periodEnd: null,
      checkoutId: null,
      mode: PAYMENT_MODE.Test,
      testOffer: null
    })
  })

  it('takes the customer, the mode and the metadata of the checkout when the subscription inside a refund has none', () => {
    const event = read(
      {
        id: 'ref_1',
        mode: 'test',
        subscription: { id: 'sub_3', status: 'active' },
        customer: { id: 'cust_3' },
        checkout: { id: 'ch_3', metadata: { checkoutId: 'c3' } },
        metadata: 'not metadata'
      },
      'refund.created'
    )

    expect(event.subscription).toMatchObject({
      subscriptionId: 'sub_3',
      customerId: 'cust_3',
      checkoutId: 'c3',
      mode: 'test'
    })
  })

  it('reads a dispute whose customer and checkout are not what Creem sends, with none of them', () => {
    const event = read(
      { id: 'disp_1', subscription: { id: 'sub_4', status: 'past_due' }, customer: 7, checkout: 'x' },
      'dispute.created'
    )

    expect(event.subscription).toMatchObject({
      subscriptionId: 'sub_4',
      customerId: null,
      checkoutId: null,
      state: 'pastDue'
    })
  })

  it('says what Creem answered with no message, and with several', async () => {
    const answering = (status: number, body: string): CreemGateway =>
      new CreemGateway({ environment: PAYMENT_MODE.Test, apiKey: 'k', webhookSecret: SECRET }, () =>
        Promise.resolve(new Response(body, { status }))
      )

    await expect(answering(400, '{}').readSubscription('x')).rejects.toThrow(/answered 400$/)
    await expect(answering(422, '{"message":["a","b"]}').readSubscription('x')).rejects.toThrow('422: a; b')
    await expect(answering(500, '{"message":3}').readSubscription('x')).rejects.toThrow(/answered 500$/)
  })
})

describe('the edges of the fake gateway (task 17.3)', () => {
  it('refuses a signed body that is no event, a payment of no checkout, and a subscription it does not know', async () => {
    const fake = new FakePaymentGateway({ now: () => NOW }, SECRET)
    const body = Buffer.from('{"not":"an event"}')
    const garbage = Buffer.from('not json')

    expect(() => fake.readEvent(body, { 'fake-signature': fake.sign(body) })).toThrow('not an event')
    expect(() => fake.readEvent(garbage, { 'fake-signature': fake.sign(garbage) })).toThrow('not an event')
    expect(() => fake.pay('nobody')).toThrow('No checkout')
    await expect(fake.cancel('sub_nobody', 'now')).rejects.toBeInstanceOf(GatewayRefused)
    expect(fake.subscriptionOfCheckout('nobody')).toBeUndefined()
  })
})
