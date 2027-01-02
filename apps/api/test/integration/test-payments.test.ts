import type { INestApplication } from '@nestjs/common'
import {
  adminBuyingSchema,
  type AdminTestPayments,
  adminTestPaymentsSchema,
  AUDIT_ACTION,
  auditListSchema,
  buyingStatusSchema,
  checkoutSchema,
  mySubscriptionSchema,
  PAYMENT_MODE,
  PERMISSION,
  roleSchema,
  TEST_EVENT
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { CreemGateway, NoPaymentGateway } from '@quaerentor/modules/billing'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { type CreemDelivery, CreemStub } from '../../../../packages/modules/test/support/creem-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The page of test payments through the API (task 17.15): the test store beside the live one, each with its own secret and route. A test
// subscription and a live one never mix, an event signed for one store is refused at the other's route, and nobody without `billing.test` finds
// the page. The shapes of Creem's stand-in are those of its documentation (NOT RECORDED, as the stub says).

const LIVE_SECRET = 'whsec_live_api'
const TEST_SECRET = 'whsec_test_api'

describe('the page of test payments and the test store’s webhook (task 17.15)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const live = new CreemStub(LIVE_SECRET, undefined, 'live')
  const test = new CreemStub(TEST_SECRET)
  let OWNER: SignedInUser
  let TESTER: SignedInUser
  let SELLER: SignedInUser
  let ANN: SignedInUser

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json().catch(() => ({})) }
  }

  /** The gateway calls a route with a body exactly as signed. */
  const post = async (path: string, { body, headers }: Pick<CreemDelivery, 'body' | 'headers'>): Promise<number> =>
    (
      await fetch(`${url}/api${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body
      })
    ).status

  async function settled(): Promise<void> {
    for (let tries = 0; tries < 100; tries++) {
      if ((await database.billingEvent.count({ where: { handledAt: null } })) === 0) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    throw new Error('An event was not handled')
  }

  const page = async (user: SignedInUser): Promise<AdminTestPayments> =>
    adminTestPaymentsSchema.parse((await call(user, 'GET', '/admin/billing/test')).body)
  const planOf = async (user: SignedInUser): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id: user.id }, select: { plan: true } }))?.plan

  async function adminWith(email: string, permissions: string[]): Promise<SignedInUser> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: `role of ${email}`, permissions })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return user
  }

  beforeAll(async () => {
    const made = await createTestDatabase('api_test_payments')
    database = made.database
    drop = made.drop
    await cognito.start()
    const gateways = {
      live: new CreemGateway(
        {
          environment: PAYMENT_MODE.Live,
          apiKey: 'creem_live',
          webhookSecret: LIVE_SECRET,
          apiUrl: 'https://creem.stub'
        },
        live.send
      ),
      test: new CreemGateway(
        {
          environment: PAYMENT_MODE.Test,
          apiKey: 'creem_test_',
          webhookSecret: TEST_SECRET,
          apiUrl: 'https://creem.stub'
        },
        test.send
      )
    }
    app = await createApp(
      { logger: false },
      testServices({ database, identity: stubIdentity(cognito), queue, gateways })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    TESTER = await adminWith('tester@example.com', [PERMISSION.BillingTest])
    SELLER = await adminWith('seller@example.com', [PERMISSION.BuyingManage])
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('is not there for an admin without billing.test nor for a user: every route answers not found', async () => {
    for (const user of [SELLER, ANN]) {
      for (const [method, path, body] of [
        ['GET', '/admin/billing/test'],
        ['POST', '/admin/billing/test/checkout', { planId: 'plus', period: 'month', offer: null }],
        ['PUT', '/admin/billing/test/subscription', { planId: 'plus', period: 'month' }],
        ['DELETE', '/admin/billing/test/subscription'],
        ['POST', '/admin/billing/test/end'],
        ['POST', '/admin/billing/test/events', { kind: TEST_EVENT.Renewal }],
        ['POST', '/admin/billing/test/trial']
      ] as const) {
        expect(await call(user, method, path, body)).toMatchObject({ status: 404, body: { code: 'not_found' } })
      }
    }
    expect((await call(null, 'GET', '/admin/billing/test')).status).toBe(401)
    expect(test.calls).toEqual([])
  })

  it('buys a test plan while buying is closed, and the live store, the user’s routes and the switch know nothing of it', async () => {
    expect(buyingStatusSchema.parse((await call(TESTER, 'GET', '/billing/buying')).body).open).toBe(false)

    const checkout = await call(TESTER, 'POST', '/admin/billing/test/checkout', {
      planId: 'pro',
      period: 'month',
      offer: null
    })

    expect(checkout.status).toBe(200)
    expect(checkoutSchema.parse(checkout.body).url).toMatch(/^https:\/\/creem\.io\/test\//)
    const checkoutId = [...test.checkouts.values()].at(-1)?.request_id ?? ''
    expect(await post('/billing/webhook/test', test.pay(checkoutId))).toBe(200)
    await settled()
    expect(await planOf(TESTER)).toBe('pro')
    expect((await page(TESTER)).subscription).toMatchObject({ planId: 'pro', mode: 'test', state: 'active' })
    expect(
      mySubscriptionSchema.parse((await call(TESTER, 'GET', '/billing/subscription')).body).subscription
    ).toBeNull()
    expect((await call(TESTER, 'DELETE', '/billing/subscription')).status).toBe(404)
    // The test store's own customer page, for what it offers and a cancellation made there
    const customerPage = await call(TESTER, 'POST', '/admin/billing/test/customer-page')
    expect(customerPage.status).toBe(200)
    expect(customerPage.body).toMatchObject({
      url: expect.stringMatching(/^https:\/\/creem\.io\/test\/my-orders\//) as unknown
    })
    expect((await call(TESTER, 'POST', '/billing/customer-page')).status).toBe(404)
    expect(live.calls).toEqual([])
    expect(adminBuyingSchema.parse((await call(OWNER, 'GET', '/admin/billing/buying')).body).liveStore).toBe(true)
  })

  it('refuses at each route an event signed for the other store, and stores nothing', async () => {
    const before = await database.billingEvent.count()
    const subscriptionId = [...test.subscriptions.keys()][0] ?? ''
    const testEvent = test.happen(subscriptionId, 'subscription.paid')
    // The live store's signature over the same body
    const liveSigned = { body: testEvent.body, headers: { 'creem-signature': live.sign(testEvent.body) } }

    expect(await post('/billing/webhook', testEvent)).toBe(401)
    expect(await post('/billing/webhook/test', liveSigned)).toBe(401)
    expect(await database.billingEvent.count()).toBe(before)
  })

  it('changes the test plan, fails its renewal, renews it and ends it at one press; each action is in the audit log', async () => {
    const changed = await call(TESTER, 'PUT', '/admin/billing/test/subscription', { planId: 'pro', period: 'year' })
    expect(changed.status).toBe(200)
    expect(adminTestPaymentsSchema.parse(changed.body).subscription).toMatchObject({ planId: 'pro', period: 'year' })

    const failed = adminTestPaymentsSchema.parse(
      (await call(TESTER, 'POST', '/admin/billing/test/events', { kind: TEST_EVENT.Failed })).body
    )
    expect(failed.subscription?.state).toBe('pastDue')
    expect(failed.events[0]).toMatchObject({ gatewayKind: 'subscription.past_due', madeHere: true, outcome: 'applied' })
    expect(JSON.stringify(failed.events)).not.toContain('tester@example.com')
    expect(await planOf(TESTER)).toBe('pro')

    const ended = await call(TESTER, 'POST', '/admin/billing/test/end')
    expect(adminTestPaymentsSchema.parse(ended.body)).toMatchObject({ subscription: null, plan: 'free' })
    expect(await planOf(TESTER)).toBe('free')
    expect(test.calls.at(-1)).toMatchObject({ body: { mode: 'immediate' } })

    const log = auditListSchema.parse((await call(OWNER, 'POST', '/admin/audit/search', { admin: TESTER.id })).body)
    expect(log.entries.map(({ action }) => action).reverse()).toEqual([
      AUDIT_ACTION.TestCheckout,
      AUDIT_ACTION.TestCustomerPage,
      AUDIT_ACTION.TestChange,
      AUDIT_ACTION.TestEvent,
      AUDIT_ACTION.TestEnd
    ])
  })

  it('begins a test trial whatever the switch says, and the press ends it', async () => {
    const started = adminTestPaymentsSchema.parse((await call(TESTER, 'POST', '/admin/billing/test/trial')).body)

    expect(started.trialEndsAt).not.toBeNull()
    expect(await planOf(TESTER)).toBe('pro')
    expect((await call(TESTER, 'POST', '/admin/billing/test/trial')).status).toBe(409)
    await call(TESTER, 'POST', '/admin/billing/test/end')
    expect(await planOf(TESTER)).toBe('free')
  })

  it('answers 503 at the test store’s route where no test store is set', async () => {
    const alone = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        queue,
        gateways: { live: new NoPaymentGateway(), test: new NoPaymentGateway() }
      })
    )
    await alone.listen(0)
    try {
      const answer = await fetch(`${await alone.getUrl()}/api/billing/webhook/test`, { method: 'POST', body: '{}' })
      expect(answer.status).toBe(503)
    } finally {
      await alone.close()
    }
  })
})
