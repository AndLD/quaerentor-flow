import type { INestApplication } from '@nestjs/common'
import {
  adminBuyingSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  auditListSchema,
  BUYING,
  buyingStatusSchema,
  checkoutSchema,
  customerPageSchema,
  mySubscriptionSchema,
  PAYMENT_MODE,
  PERMISSION,
  roleSchema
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

// Every webhook of the gateway through the API's route (task 17.3), with Creem's adapter and the payloads of Creem's documentation (NOT RECORDED:
// the stub says where they come from; the test payments of 17.1 replace them with recorded ones).

const SECRET = 'whsec_api_test'

describe("the API's subscriptions and the gateway's webhook (task 17.3)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const creem = new CreemStub(SECRET, undefined, 'live')
  let OWNER: SignedInUser
  let SELLER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  let EARLY_TAG = ''

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; headers: Headers }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json().catch(() => ({})), headers: response.headers }
  }

  /** The gateway calls the route with a body exactly as signed. */
  const post = async ({ body, headers }: Pick<CreemDelivery, 'body' | 'headers'>): Promise<number> =>
    (
      await fetch(`${url}/api/billing/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body
      })
    ).status

  /** Waits until every stored event was handled: the route hands each on after its answer. */
  async function settled(): Promise<void> {
    for (let tries = 0; tries < 100; tries++) {
      if ((await database.billingEvent.count({ where: { handledAt: null } })) === 0) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    throw new Error('An event was not handled')
  }

  const mine = async (user: SignedInUser): Promise<ReturnType<typeof mySubscriptionSchema.parse>['subscription']> =>
    mySubscriptionSchema.parse((await call(user, 'GET', '/billing/subscription')).body).subscription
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

  /** A user buys a plan at the gateway and pays: the gateway's call of the payment, and the subscription's id there. */
  async function buy(user: SignedInUser, planId = 'plus', period = 'month'): Promise<string> {
    const checkout = await call(user, 'POST', '/billing/checkout', { planId, period })
    expect(checkout.status).toBe(200)
    const checkoutId = [...creem.checkouts.values()].at(-1)?.request_id ?? ''
    expect(await post(creem.pay(checkoutId))).toBe(200)
    await settled()
    return creem.subscriptionOf(checkoutId)?.id ?? ''
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_billing')
    database = test.database
    drop = test.drop
    await cognito.start()
    const gateway = new CreemGateway(
      { environment: PAYMENT_MODE.Live, apiKey: 'creem_live_api', webhookSecret: SECRET, apiUrl: 'https://creem.stub' },
      creem.send
    )
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        queue,
        gateways: { live: gateway, test: new NoPaymentGateway() }
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    SELLER = await adminWith('seller@example.com', [PERMISSION.BuyingManage])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    const tag = (await call(OWNER, 'POST', '/admin/user-tags', { title: 'Early', colour: 'blue' })).body as {
      id: string
    }
    EARLY_TAG = tag.id
    expect((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/tags/${EARLY_TAG}`)).status).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('keeps buying closed by default: the prices are shown, and no checkout is made, by the API too', async () => {
    expect(buyingStatusSchema.parse((await call(ANN, 'GET', '/billing/buying')).body).open).toBe(false)
    const refused = await call(ANN, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })

    expect(refused.status).toBe(403)
    expect(refused.body).toMatchObject({ code: API_ERROR_CODE.BuyingClosed })
    expect(creem.calls).toEqual([])
    expect((await call(null, 'GET', '/plans')).status).toBe(200)
  })

  it('lets only buying.manage set the switch, each setting a line of the audit log, and opens it for a tag', async () => {
    const setting = { position: BUYING.Tagged, tagId: EARLY_TAG }
    expect((await call(ANN, 'PUT', '/admin/billing/buying', setting)).status).toBe(403)
    expect((await call(null, 'GET', '/admin/billing/buying')).status).toBe(401)
    expect((await call(SELLER, 'PUT', '/admin/billing/buying', { position: BUYING.Tagged, tagId: null })).status).toBe(
      400
    )
    expect(
      (
        await call(SELLER, 'PUT', '/admin/billing/buying', {
          position: BUYING.Tagged,
          tagId: '00000000-0000-4000-8000-0000000000ff'
        })
      ).status
    ).toBe(404)

    const set = await call(SELLER, 'PUT', '/admin/billing/buying', setting)

    expect(set.status).toBe(200)
    expect(adminBuyingSchema.parse(set.body)).toMatchObject({
      position: BUYING.Tagged,
      tag: { id: EARLY_TAG, title: 'Early' }
    })
    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.BuyingSet })).body
    )
    expect(log.entries[0]).toMatchObject({ action: AUDIT_ACTION.BuyingSet, change: setting })
    expect(buyingStatusSchema.parse((await call(ANN, 'GET', '/billing/buying')).body).open).toBe(true)
    expect(buyingStatusSchema.parse((await call(BOB, 'GET', '/billing/buying')).body).open).toBe(false)
    expect(buyingStatusSchema.parse((await call(null, 'GET', '/billing/buying')).body)).toMatchObject({ open: false })
    expect((await call(BOB, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })).status).toBe(403)
  })

  it('makes a checkout at the current price and sends the buyer to the gateway; the payment gives the plan', async () => {
    const answer = await call(ANN, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })
    expect(answer.status).toBe(200)
    expect(checkoutSchema.parse(answer.body).url).toMatch(/^https:\/\/creem\.io\/checkout\//)
    expect(creem.calls.at(-1)?.body).toMatchObject({ success_url: 'http://localhost/plans?checkout=done' })
    const checkoutId = [...creem.checkouts.values()].at(-1)?.request_id ?? ''

    expect(await post(creem.pay(checkoutId))).toBe(200)
    await settled()

    expect(await mine(ANN)).toMatchObject({
      planId: 'plus',
      period: 'month',
      state: 'active',
      mode: 'live',
      next: null
    })
    expect(await planOf(ANN)).toBe('plus')
    expect((await call(ANN, 'POST', '/billing/checkout', { planId: 'pro', period: 'month' })).body).toMatchObject({
      code: API_ERROR_CODE.SubscriptionExists
    })
    expect((await call(ANN, 'POST', '/billing/checkout', { planId: 'gold', period: 'month' })).status).toBe(409)
  })

  it('refuses a call with no signature or a wrong one, and stores nothing of it', async () => {
    const id = creem.subscriptionOf([...creem.checkouts.values()].at(-1)?.request_id ?? '')?.id ?? ''
    const { body } = creem.happen(id, 'subscription.canceled')
    const before = await database.billingEvent.count()

    expect(await post({ body, headers: {} })).toBe(401)
    expect(await post({ body, headers: { 'creem-signature': creem.sign(Buffer.from('another body')) } })).toBe(401)
    expect(
      await post({
        body: Buffer.from(body.toString().replace('canceled', 'paid')),
        headers: { 'creem-signature': creem.sign(body) }
      })
    ).toBe(401)

    expect(await database.billingEvent.count()).toBe(before)
    expect((await mine(ANN))?.state).toBe('active')
  })

  it('renews, and a renewal sent again is ignored', async () => {
    const id = creem.subscriptionOf([...creem.checkouts.values()].at(-1)?.request_id ?? '')?.id ?? ''
    const first = (await mine(ANN))?.periodEnd ?? ''
    const renewal = creem.happen(id, 'subscription.paid')

    expect(await post(renewal)).toBe(200)
    expect(await post(renewal)).toBe(200)
    await settled()

    const periodEnd = (await mine(ANN))?.periodEnd ?? ''
    expect(new Date(periodEnd).getTime() - new Date(first).getTime()).toBe(30 * 24 * 60 * 60 * 1000)
    expect(await database.billingEvent.count({ where: { id: renewal.eventId } })).toBe(1)
  })

  it('keeps the plan while a failed renewal is tried again, and is active again when a try pays', async () => {
    const id = creem.subscriptionOf([...creem.checkouts.values()].at(-1)?.request_id ?? '')?.id ?? ''

    await post(creem.happen(id, 'subscription.past_due', new Date(Date.now() + 1000)))
    await settled()
    expect((await mine(ANN))?.state).toBe('pastDue')
    expect(await planOf(ANN)).toBe('plus')
    await post(creem.happen(id, 'subscription.past_due', new Date(Date.now() + 2000)))
    await post(creem.happen(id, 'subscription.paid', new Date(Date.now() + 3000)))
    await settled()

    expect((await mine(ANN))?.state).toBe('active')
    expect(await planOf(ANN)).toBe('plus')
  })

  it('is reached during the maintenance mode, when a change of a user is refused', async () => {
    const id = creem.subscriptionOf([...creem.checkouts.values()].at(-1)?.request_id ?? '')?.id ?? ''
    const start = await call(OWNER, 'PUT', '/admin/maintenance', {
      expectedEnd: new Date(Date.now() + 3_600_000).toISOString()
    })
    expect(start.status).toBe(200)

    expect((await call(ANN, 'DELETE', '/billing/subscription')).status).toBe(503)
    expect(await post(creem.happen(id, 'subscription.scheduled_cancel', new Date(Date.now() + 4000)))).toBe(200)
    await settled()

    expect((await mine(ANN))?.state).toBe('ending')
    expect((await call(OWNER, 'DELETE', '/admin/maintenance')).status).toBe(200)
  })

  it('takes two events in the wrong order: the newer end holds, the older payment is ignored', async () => {
    const id = creem.subscriptionOf([...creem.checkouts.values()].at(-1)?.request_id ?? '')?.id ?? ''
    const older = creem.happen(id, 'subscription.paid', new Date(Date.now() + 5000))
    const newer = creem.happen(id, 'subscription.canceled', new Date(Date.now() + 6000))

    await post(newer)
    await settled()
    await post(older)
    await settled()

    expect(await mine(ANN)).toBeNull()
    expect(await planOf(ANN)).toBe('free')
    const outcomes = await database.billingEvent.findMany({ where: { id: { in: [older.eventId, newer.eventId] } } })
    expect(Object.fromEntries(outcomes.map(({ id: eventId, outcome }) => [eventId, outcome]))).toEqual({
      [newer.eventId]: 'applied',
      [older.eventId]: 'older'
    })
  })

  it.each([
    ['refund.created', 'refund'],
    ['dispute.created', 'dispute']
  ])('ends the paid plan at once on %s, and cancels the subscription at the gateway', async (eventType, reason) => {
    await call(SELLER, 'PUT', '/admin/billing/buying', { position: BUYING.Everyone, tagId: null })
    const id = await buy(BOB, 'pro', 'year')
    expect(await planOf(BOB)).toBe('pro')

    expect(await post(creem.happen(id, eventType, new Date(Date.now() + 1000)))).toBe(200)
    await settled()

    expect(await planOf(BOB)).toBe('free')
    expect(await database.subscription.findFirst({ where: { gatewaySubscriptionId: id } })).toMatchObject({
      state: 'ended',
      endReason: reason
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(creem.calls.at(-1)).toMatchObject({ path: `/v1/subscriptions/${id}/cancel`, body: { mode: 'immediate' } })
  })

  it('changes to a bigger plan at once, waits with a smaller one, and cancels at the end of the period', async () => {
    const id = await buy(BOB, 'plus', 'month')

    const bigger = await call(BOB, 'PUT', '/billing/subscription', { planId: 'pro', period: 'month' })
    expect(bigger.status).toBe(200)
    expect(creem.calls.at(-1)).toMatchObject({
      path: `/v1/subscriptions/${id}/upgrade`,
      body: { update_behavior: 'proration-charge-immediately' }
    })
    expect(await planOf(BOB)).toBe('pro')
    const smaller = await call(BOB, 'PUT', '/billing/subscription', { planId: 'plus', period: 'year' })
    expect(mySubscriptionSchema.parse(smaller.body).subscription).toMatchObject({
      planId: 'pro',
      next: { planId: 'plus', period: 'year' }
    })
    expect(await planOf(BOB)).toBe('pro')

    const cancelled = await call(BOB, 'DELETE', '/billing/subscription')
    expect(mySubscriptionSchema.parse(cancelled.body).subscription).toMatchObject({ state: 'ending', next: null })
    expect((await call(BOB, 'PUT', '/billing/subscription', { planId: 'pro', period: 'year' })).body).toMatchObject({
      code: API_ERROR_CODE.SubscriptionBusy
    })
    expect((await call(null, 'GET', '/billing/subscription')).status).toBe(401)
  })

  it("tells the price a subscription pays, and opens the customer's own page at the gateway for the one who holds it (task 17.7)", async () => {
    const erin = await signedIn(url, cognito, 'erin@example.com')
    expect((await call(erin, 'POST', '/billing/customer-page')).status).toBe(404)
    expect((await call(null, 'POST', '/billing/customer-page')).status).toBe(401)
    const id = await buy(erin, 'plus', 'month')
    expect(await mine(erin)).toMatchObject({ price: { amountCents: 300, currency: 'USD' } })

    const page = await call(erin, 'POST', '/billing/customer-page')

    expect(page.status).toBe(200)
    expect(customerPageSchema.parse(page.body).url).toContain('https://creem.io/')
    expect(page.headers.get('cache-control')).toBe('no-store')
    expect(creem.calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/v1/customers/billing',
      body: { customer_id: creem.subscriptions.get(id)?.customer.id, subscription_id: id }
    })
    creem.failNext = { status: 503, message: 'down' }
    expect(await call(erin, 'POST', '/billing/customer-page')).toMatchObject({
      status: 502,
      body: { code: API_ERROR_CODE.GatewayRefused }
    })
  })

  it("acts on the user's own subscription alone: another's is never named, and a user with none is told not found (task 17.7)", async () => {
    const frank = await signedIn(url, cognito, 'frank@example.com')
    const grace = await signedIn(url, cognito, 'grace@example.com')
    const id = await buy(frank, 'plus', 'month')
    const before = creem.calls.length

    // Grace holds none: each route answers not found, and the gateway is asked nothing
    expect((await call(grace, 'POST', '/billing/customer-page')).status).toBe(404)
    expect((await call(grace, 'PUT', '/billing/subscription', { planId: 'pro', period: 'month' })).status).toBe(404)
    expect((await call(grace, 'DELETE', '/billing/subscription')).status).toBe(404)
    // A subscription's id in a body is refused, whoever it belongs to, so none of Frank's can be reached by naming it
    for (const method of ['PUT', 'POST'] as const) {
      const path = method === 'PUT' ? '/billing/subscription' : '/billing/checkout'
      const named = await call(grace, method, path, { planId: 'pro', period: 'month', subscriptionId: id })
      expect(named.status).toBe(400)
    }
    expect(creem.calls).toHaveLength(before)
    expect(await mine(frank)).toMatchObject({ planId: 'plus', state: 'active' })
    expect(await mine(grace)).toBeNull()
  })

  it('tells a refusal of the gateway as 502 and changes nothing', async () => {
    const carol = await signedIn(url, cognito, 'carol@example.com')
    creem.failNext = { status: 503, message: 'down' }

    const refused = await call(carol, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })

    expect(refused.status).toBe(502)
    expect(refused.body).toMatchObject({ code: API_ERROR_CODE.GatewayRefused })
  })

  it('cancels the subscription at once when the user asks to delete the account, and the account is on the Free plan', async () => {
    const dave = await signedIn(url, cognito, 'dave@example.com')
    const id = await buy(dave, 'plus', 'month')

    // The stub gives every person the same password
    const asked = await call(dave, 'POST', '/account/deletion', { password: 'a-good-password' })

    expect(asked.status).toBe(200)
    expect(creem.calls.at(-1)).toMatchObject({ path: `/v1/subscriptions/${id}/cancel`, body: { mode: 'immediate' } })
    expect(await database.subscription.findFirst({ where: { gatewaySubscriptionId: id } })).toMatchObject({
      state: 'ended',
      endReason: 'deletion'
    })
    expect(await planOf(dave)).toBe('free')
  })
})
