import type { INestApplication } from '@nestjs/common'
import {
  billingListSchema,
  billingTotalsSchema,
  paymentListSchema,
  BUYING,
  notificationListSchema,
  PAYMENT_MODE,
  PERMISSION,
  roleSchema,
  userBillingSchema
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

// What a user is told of a failed payment, a renewal and the end of a paid plan, once each whatever the gateway repeats (task 17.8), and the admins'
// page of the subscriptions and the payments: who may read it, the modes apart, and no secret (payloads of Creem's documentation: NOT RECORDED).

const SECRET = 'whsec_notices_test'
const API_KEY = 'creem_test_notices_api_key'
const SECOND = 1000

describe('the notices of billing and the admins’ page of it (task 17.8)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const creem = new CreemStub(SECRET, undefined, 'live')
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let SELLER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  let subscriptionId = ''
  let later = 0

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; text: string }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    return { status: response.status, body: text === '' ? {} : (JSON.parse(text) as unknown), text }
  }

  const post = async ({ body, headers }: Pick<CreemDelivery, 'body' | 'headers'>): Promise<number> =>
    (
      await fetch(`${url}/api/billing/webhook`, {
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

  /** What the gateway tells next, each a second after the one before, so that the order is the one the test means. */
  async function happen(eventType: string, times = 1): Promise<void> {
    const delivery = creem.happen(subscriptionId, eventType, new Date(Date.now() + ++later * SECOND))
    for (let each = 0; each < times; each++) expect(await post(delivery)).toBe(200)
    await settled()
  }

  const told = async (user: SignedInUser): Promise<{ kind: string; params: Record<string, unknown> }[]> =>
    notificationListSchema
      .parse((await call(user, 'POST', '/notifications/search', {})).body)
      .items.filter(({ kind }) => kind.startsWith('account.p'))

  /** The notices of one kind: two that are made in the same millisecond come in the order of their random ids, so no test takes one by its place. */
  const toldOf = async (
    user: SignedInUser,
    kind: string
  ): Promise<{ kind: string; params: Record<string, unknown> }[]> =>
    (await told(user)).filter((notice) => notice.kind === kind)

  /**
   * What a user is told once `count` notices of the kind are there (I-262). An event is marked handled when its change is kept, and its notice is told
   * after that, so a reader that waits only for the mark can read before the notice: it is late, never lost. Fewer than `count` after the wait is a failure.
   */
  async function toldWhen(
    user: SignedInUser,
    kind: string,
    count: number
  ): Promise<{ kind: string; params: Record<string, unknown> }[]> {
    let found = await toldOf(user, kind)
    for (let tries = 0; tries < 100 && found.length < count; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      found = await toldOf(user, kind)
    }
    return found
  }

  async function adminWith(email: string, permissions: string[]): Promise<SignedInUser> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: `role of ${email}`, permissions })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return user
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_billing_notices')
    database = test.database
    drop = test.drop
    await cognito.start()
    const gateway = new CreemGateway(
      { environment: PAYMENT_MODE.Live, apiKey: API_KEY, webhookSecret: SECRET, apiUrl: 'https://creem.stub' },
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
    VIEWER = await adminWith('viewer@example.com', [PERMISSION.BillingView])
    SELLER = await adminWith('seller@example.com', [PERMISSION.BuyingManage])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    expect((await call(OWNER, 'PUT', '/admin/billing/buying', { position: BUYING.Everyone, tagId: null })).status).toBe(
      200
    )
    expect((await call(ANN, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })).status).toBe(200)
    const checkoutId = [...creem.checkouts.values()].at(-1)?.request_id ?? ''
    expect(await post(creem.pay(checkoutId))).toBe(200)
    await settled()
    subscriptionId = creem.subscriptionOf(checkoutId)?.id ?? ''
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('tells nothing of the first payment: the page of the plan and the gateway’s receipt say it', async () => {
    expect(await told(ANN)).toEqual([])
  })

  it('tells a failed renewal once, whatever the gateway repeats, with the plan in it', async () => {
    await happen('subscription.past_due', 2)
    await happen('subscription.past_due')

    await toldWhen(ANN, 'account.payment_failed', 1)

    expect(await told(ANN)).toMatchObject([
      { kind: 'account.payment_failed', params: { plan: 'plus', period: 'month' } }
    ])
  })

  it('tells the renewal that mends it once, a delivery that came twice included', async () => {
    await happen('subscription.paid', 2)

    expect(await toldWhen(ANN, 'account.plan_renewed', 1)).toHaveLength(1)
    expect(await toldOf(ANN, 'account.payment_failed')).toHaveLength(1)
  })

  it('tells the end when the tries run out, with why, and nothing to the users it is not about', async () => {
    await happen('subscription.past_due')
    await happen('subscription.canceled')

    const [ended] = await toldWhen(ANN, 'account.plan_ended', 1)

    expect(ended).toMatchObject({ kind: 'account.plan_ended', params: { plan: 'plus', cause: 'payment_failed' } })
    expect(await told(BOB)).toEqual([])
    expect(await database.user.findUnique({ where: { id: ANN.id }, select: { plan: true } })).toEqual({ plan: 'free' })
  })

  it('lets only billing.view read the page: not a seller, not a user, not a visitor', async () => {
    const search = { mode: 'live' }
    for (const [path, method, body] of [
      ['/admin/billing/payments/search', 'POST', search],
      ['/admin/billing/totals', 'GET', undefined]
    ] as const) {
      expect((await call(VIEWER, method, path, body)).status).toBe(200)
      expect((await call(SELLER, method, path, body)).status).toBe(403)
      expect((await call(ANN, method, path, body)).status).toBe(403)
      expect((await call(null, method, path, body)).status).toBe(401)
    }

    expect((await call(VIEWER, 'POST', '/admin/billing/search', search)).status).toBe(200)
    expect((await call(OWNER, 'POST', '/admin/billing/search', search)).status).toBe(200)
    expect((await call(SELLER, 'POST', '/admin/billing/search', search)).status).toBe(403)
    expect((await call(ANN, 'POST', '/admin/billing/search', search)).status).toBe(403)
    expect((await call(null, 'POST', '/admin/billing/search', search)).status).toBe(401)
    expect((await call(SELLER, 'GET', `/admin/users/${ANN.id}/billing`)).status).toBe(403)
    expect((await call(null, 'GET', `/admin/users/${ANN.id}/billing`)).status).toBe(401)
  })

  it('lists the subscriptions of one mode at a time, by state and by a part of the email', async () => {
    const live = billingListSchema.parse((await call(VIEWER, 'POST', '/admin/billing/search', { mode: 'live' })).body)
    const test = billingListSchema.parse((await call(VIEWER, 'POST', '/admin/billing/search', { mode: 'test' })).body)

    expect(live.subscriptions).toMatchObject([
      {
        user: { id: ANN.id, email: 'ann@example.com' },
        mode: 'live',
        planId: 'plus',
        period: 'month',
        state: 'ended',
        endReason: 'gateway',
        price: { currency: 'USD' }
      }
    ])
    // The test store's are apart: nothing of the live one is among them
    expect(test.subscriptions).toEqual([])
    for (const [search, count] of [
      [{ mode: 'live', state: 'ended' }, 1],
      [{ mode: 'live', state: 'active' }, 0],
      [{ mode: 'live', user: 'ANN@exam' }, 1],
      [{ mode: 'live', user: 'bob@' }, 0]
    ] as const) {
      const answer = billingListSchema.parse((await call(VIEWER, 'POST', '/admin/billing/search', search)).body)
      expect(answer.subscriptions).toHaveLength(count)
    }
  })

  it('lists the payments once each, at what the gateway charged, and says when it does not know', async () => {
    const list = paymentListSchema.parse(
      (await call(VIEWER, 'POST', '/admin/billing/payments/search', { mode: 'live' })).body
    )

    // Newest first: the failed try after the renewal, the renewal, the second failed try, the first, and the payment of the checkout
    expect(list.payments.map(({ result, reason, amount }) => [result, reason, amount])).toEqual([
      ['failed', null, null],
      ['paid', 'renewal', { amountCents: 300, currency: 'USD' }],
      ['failed', null, null],
      ['failed', null, null],
      ['paid', 'first', { amountCents: 300, currency: 'USD' }]
    ])
    expect(
      list.payments.every(({ user, planId, mode }) => user?.id === ANN.id && planId === 'plus' && mode === 'live')
    ).toBe(true)
    expect(list.next).toBeNull()
    const failed = paymentListSchema.parse(
      (await call(VIEWER, 'POST', '/admin/billing/payments/search', { mode: 'live', result: 'failed', user: ANN.id }))
        .body
    )
    expect(failed.payments).toHaveLength(3)
    const today = new Date().toISOString().slice(0, 10)
    const none = paymentListSchema.parse(
      (
        await call(VIEWER, 'POST', '/admin/billing/payments/search', {
          mode: 'live',
          from: '2000-01-01',
          to: '2000-01-02'
        })
      ).body
    )
    expect(none.payments).toEqual([])
    expect(
      paymentListSchema.parse(
        (await call(VIEWER, 'POST', '/admin/billing/payments/search', { mode: 'live', from: today, to: today })).body
      ).payments
    ).toHaveLength(5)
    expect(
      paymentListSchema.parse((await call(VIEWER, 'POST', '/admin/billing/payments/search', { mode: 'test' })).body)
        .payments
    ).toEqual([])
  })

  it('counts the totals of the live mode alone, where a test subscription counts nowhere', async () => {
    expect(billingTotalsSchema.parse((await call(VIEWER, 'GET', '/admin/billing/totals')).body)).toEqual({
      payingUsers: 0,
      monthlyIncome: { amountCents: 0, currency: 'USD' },
      failedOpen: 0
    })
  })

  it('refuses a search that would list everyone: a mode is named, and a few letters of an email at least', async () => {
    expect((await call(VIEWER, 'POST', '/admin/billing/search', {})).status).toBe(400)
    expect((await call(VIEWER, 'POST', '/admin/billing/search', { mode: 'live', user: 'a' })).status).toBe(400)
    expect((await call(VIEWER, 'POST', '/admin/billing/search', { mode: 'live', card: '4242' })).status).toBe(400)
  })

  it('shows a user’s billing with the events of the gateway and what became of each, and no secret', async () => {
    const answer = await call(VIEWER, 'GET', `/admin/users/${ANN.id}/billing`)
    const billing = userBillingSchema.parse(answer.body)

    expect(billing).toMatchObject({ user: { id: ANN.id, email: 'ann@example.com' }, plan: 'free' })
    expect(billing.subscriptions).toHaveLength(1)
    expect(billing.events.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['paid', 'paymentFailed', 'ended']))
    expect(billing.events.every(({ mode, outcome }) => mode === 'live' && outcome !== null)).toBe(true)
    expect(billing.events.every(({ gatewaySubscriptionId }) => gatewaySubscriptionId === subscriptionId)).toBe(true)
    // The newest first
    const times = billing.events.map(({ occurredAt }) => Date.parse(occurredAt))
    expect(times).toEqual([...times].sort((a, b) => b - a))
    for (const secret of [SECRET, API_KEY, 'rawBody', 'raw_body', 'card']) expect(answer.text).not.toContain(secret)
    expect(answer.text).not.toContain('"event"')
  })

  it('answers 404 for a user who is not there, and nothing of the events of another user', async () => {
    expect((await call(VIEWER, 'GET', '/admin/users/00000000-0000-4000-8000-0000000000ff/billing')).status).toBe(404)
    const bob = userBillingSchema.parse((await call(VIEWER, 'GET', `/admin/users/${BOB.id}/billing`)).body)

    expect(bob.subscriptions).toEqual([])
    expect(bob.events).toEqual([])
  })

  it('does not change a thing by being read', async () => {
    const before = await database.subscription.count()

    await call(VIEWER, 'POST', '/admin/billing/search', { mode: 'live' })
    await call(VIEWER, 'GET', `/admin/users/${ANN.id}/billing`)

    expect(await database.subscription.count()).toBe(before)
  })
})
