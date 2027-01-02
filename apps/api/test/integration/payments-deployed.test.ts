import type { INestApplication } from '@nestjs/common'
import {
  adminBuyingSchema,
  adminTestPaymentsSchema,
  API_ERROR_CODE,
  BUYING,
  buyingStatusSchema,
  plansSchema,
  WEBHOOK_PATH
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { createPaymentGateways, type PaymentGatewayValues } from '@quaerentor/modules/billing'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { CreemStub } from '../../../../packages/modules/test/support/creem-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The payments on production with buying closed (task 17.14), through the API started as the deployment starts it: the gateways are made from the
// environment's own values (`createPaymentGateways`, as main.ts does), with none of them, with the test store's alone, and with both stores. A store's
// address is a port that nothing listens on, so no call ever leaves: what is proved here is what the routes do, not what Creem answers.

const NONE: PaymentGatewayValues = {
  CREEM_LIVE_API_KEY: '',
  CREEM_LIVE_WEBHOOK_SECRET: '',
  CREEM_TEST_API_KEY: '',
  CREEM_TEST_WEBHOOK_SECRET: ''
}
const NOWHERE = 'http://127.0.0.1:9'
const TEST = {
  CREEM_TEST_API_KEY: 'creem_test_production',
  CREEM_TEST_WEBHOOK_SECRET: 'whsec_test_production',
  CREEM_TEST_API_URL: NOWHERE
}
const LIVE = {
  CREEM_LIVE_API_KEY: 'creem_live_production',
  CREEM_LIVE_WEBHOOK_SECRET: 'whsec_live_production',
  CREEM_LIVE_API_URL: NOWHERE
}

/** An event of a kind that no subscription rests on, signed as Creem signs: what a store sends for a thing the service does not follow. */
const EVENT = (): Buffer =>
  Buffer.from(
    JSON.stringify({
      id: `evt_${Math.random().toString(16).slice(2)}`,
      eventType: 'customer.created',
      created_at: Date.now(),
      object: {}
    })
  )

/** An API started for a set of values, with the calls a test makes to it. */
interface Started {
  readonly app: INestApplication
  readonly call: (
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ) => Promise<{ status: number; body: unknown }>
  readonly webhook: (path: string, body: Buffer, signature?: string) => Promise<number>
  readonly owner: SignedInUser
  readonly ann: SignedInUser
}

describe('the payments on production with buying closed (task 17.14)', () => {
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const running: INestApplication[] = []

  /** The API started with the gateways that these values make, and a user and the owner signed in to it. */
  async function start(values: PaymentGatewayValues): Promise<Started> {
    const app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        queue: new InMemoryJobQueue(),
        gateways: createPaymentGateways(values)
      })
    )
    running.push(app)
    await app.listen(0)
    const url = await app.getUrl()
    const owner = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    const ann = await signedIn(url, cognito, 'ann@example.com')
    const call: Started['call'] = async (user, method, path, body) => {
      const response = await fetch(`${url}/api${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
        ...(body !== undefined && { body: JSON.stringify(body) })
      })
      return { status: response.status, body: await response.json().catch(() => ({})) }
    }
    /** What a gateway sends a webhook with: the raw body, and the signature when it has one. */
    const webhook: Started['webhook'] = async (path, body, signature) =>
      (
        await fetch(`${url}/api${path}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(signature !== undefined && { 'creem-signature': signature })
          },
          body
        })
      ).status
    return { app, call, webhook, owner, ann }
  }

  /** An admin opens buying to everyone, as an owner would; the test puts it back. */
  const openToEveryone = (api: Started): ReturnType<Started['call']> =>
    api.call(api.owner, 'PUT', '/admin/billing/buying', { position: BUYING.Everyone, tagId: null })
  const close = (api: Started): ReturnType<Started['call']> =>
    api.call(api.owner, 'PUT', '/admin/billing/buying', { position: BUYING.Closed, tagId: null })

  beforeAll(async () => {
    const made = await createTestDatabase('api_payments_deployed')
    database = made.database
    drop = made.drop
    await cognito.start()
  })

  afterAll(async () => {
    for (const app of running) await app.close()
    await cognito.stop()
    await drop()
  })

  it('starts with no setting of the gateway, shows the prices and sells nothing, whatever the switch says', async () => {
    const api = await start(NONE)
    expect((await api.app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)

    const plans = plansSchema.parse((await api.call(null, 'GET', '/plans')).body).plans
    expect(plans.filter((plan) => Object.values(plan.prices).some(Boolean)).map((plan) => plan.id)).toEqual([
      'plus',
      'pro'
    ])
    expect(buyingStatusSchema.parse((await api.call(api.ann, 'GET', '/billing/buying')).body).open).toBe(false)

    expect((await openToEveryone(api)).status).toBe(200)
    expect(buyingStatusSchema.parse((await api.call(api.ann, 'GET', '/billing/buying')).body).open).toBe(false)
    expect(await api.call(api.ann, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })).toMatchObject({
      status: 403,
      body: { code: API_ERROR_CODE.BuyingClosed }
    })
    expect(adminBuyingSchema.parse((await api.call(api.owner, 'GET', '/admin/billing/buying')).body).liveStore).toBe(
      false
    )
    expect(adminTestPaymentsSchema.parse((await api.call(api.owner, 'GET', '/admin/billing/test')).body).store).toBe(
      false
    )
    for (const path of Object.values(WEBHOOK_PATH)) {
      expect(await api.webhook(path, EVENT())).toBe(503)
      expect(await api.webhook(path, EVENT(), 'a'.repeat(64))).toBe(503)
    }
    expect((await close(api)).status).toBe(200)
  })

  it('starts with the test store alone: its page and its webhook work, the live route knows nothing, and nothing is sold', async () => {
    const api = await start({ ...NONE, ...TEST })
    const testStore = new CreemStub(TEST.CREEM_TEST_WEBHOOK_SECRET)

    expect((await openToEveryone(api)).status).toBe(200)
    expect(await api.call(api.ann, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })).toMatchObject({
      status: 403,
      body: { code: API_ERROR_CODE.BuyingClosed }
    })
    expect(adminBuyingSchema.parse((await api.call(api.owner, 'GET', '/admin/billing/buying')).body).liveStore).toBe(
      false
    )
    expect(adminTestPaymentsSchema.parse((await api.call(api.owner, 'GET', '/admin/billing/test')).body).store).toBe(
      true
    )
    const body = EVENT()
    expect(await api.webhook(WEBHOOK_PATH.live, body, testStore.sign(body))).toBe(503)
    expect(await api.webhook(WEBHOOK_PATH.test, body)).toBe(401)
    expect(await api.webhook(WEBHOOK_PATH.test, body, 'b'.repeat(64))).toBe(401)
    expect(await api.webhook(WEBHOOK_PATH.test, body, testStore.sign(body))).toBe(200)
    expect((await close(api)).status).toBe(200)
  })

  it('starts with both stores, buying closed by default: the checkout is refused, and each webhook takes its own store’s signature alone', async () => {
    const api = await start({ ...NONE, ...TEST, ...LIVE })
    const [test, live] = [
      new CreemStub(TEST.CREEM_TEST_WEBHOOK_SECRET),
      new CreemStub(LIVE.CREEM_LIVE_WEBHOOK_SECRET, undefined, 'live')
    ]

    expect(buyingStatusSchema.parse((await api.call(api.ann, 'GET', '/billing/buying')).body).open).toBe(false)
    expect(await api.call(api.ann, 'POST', '/billing/checkout', { planId: 'pro', period: 'year' })).toMatchObject({
      status: 403,
      body: { code: API_ERROR_CODE.BuyingClosed }
    })
    const body = EVENT()
    expect(await api.webhook(WEBHOOK_PATH.live, body)).toBe(401)
    expect(await api.webhook(WEBHOOK_PATH.test, body)).toBe(401)
    expect(await api.webhook(WEBHOOK_PATH.live, body, test.sign(body))).toBe(401)
    expect(await api.webhook(WEBHOOK_PATH.test, body, live.sign(body))).toBe(401)
    expect(await api.webhook(WEBHOOK_PATH.live, body, live.sign(body))).toBe(200)
    expect(await api.webhook(WEBHOOK_PATH.test, body, test.sign(body))).toBe(200)
  })

  it('answers the webhooks during the maintenance mode, signed or not, while a change of a user is refused', async () => {
    const api = await start({ ...NONE, ...TEST, ...LIVE })
    const [test, live] = [
      new CreemStub(TEST.CREEM_TEST_WEBHOOK_SECRET),
      new CreemStub(LIVE.CREEM_LIVE_WEBHOOK_SECRET, undefined, 'live')
    ]
    const started = await api.call(api.owner, 'PUT', '/admin/maintenance', {
      expectedEnd: new Date(Date.now() + 3_600_000).toISOString()
    })
    expect(started.status).toBe(200)

    try {
      expect(await api.call(api.ann, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })).toMatchObject({
        status: 503,
        body: { code: API_ERROR_CODE.Maintenance }
      })
      const body = EVENT()
      expect(await api.webhook(WEBHOOK_PATH.live, body)).toBe(401)
      expect(await api.webhook(WEBHOOK_PATH.test, body)).toBe(401)
      expect(await api.webhook(WEBHOOK_PATH.live, body, live.sign(body))).toBe(200)
      expect(await api.webhook(WEBHOOK_PATH.test, body, test.sign(body))).toBe(200)
    } finally {
      expect((await api.call(api.owner, 'DELETE', '/admin/maintenance')).status).toBe(200)
    }
  })

  it('refuses to start with a key in the wrong store’s place, one value of a pair, or one secret for both, naming the value and never its content', () => {
    const refusals: [Partial<PaymentGatewayValues>, RegExp][] = [
      [{ ...LIVE, CREEM_LIVE_API_KEY: TEST.CREEM_TEST_API_KEY }, /CREEM_LIVE_API_KEY holds a key of the test store/],
      [{ ...TEST, CREEM_TEST_API_KEY: LIVE.CREEM_LIVE_API_KEY }, /CREEM_TEST_API_KEY holds a key of the live store/],
      [
        { CREEM_TEST_API_KEY: TEST.CREEM_TEST_API_KEY },
        /CREEM_TEST_API_KEY and CREEM_TEST_WEBHOOK_SECRET are set together/
      ],
      [
        { CREEM_LIVE_WEBHOOK_SECRET: LIVE.CREEM_LIVE_WEBHOOK_SECRET },
        /CREEM_LIVE_API_KEY and CREEM_LIVE_WEBHOOK_SECRET are set together/
      ],
      [{ ...TEST, ...LIVE, CREEM_LIVE_WEBHOOK_SECRET: TEST.CREEM_TEST_WEBHOOK_SECRET }, /are the same/]
    ]

    for (const [values, message] of refusals) {
      expect(() => createPaymentGateways({ ...NONE, ...values })).toThrow(message)
      try {
        createPaymentGateways({ ...NONE, ...values })
      } catch (error) {
        expect((error as Error).message).not.toMatch(/production/)
      }
    }
  })
})
