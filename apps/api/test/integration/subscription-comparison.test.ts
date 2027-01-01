import type { INestApplication } from '@nestjs/common'
import {
  AUDIT_ACTION,
  auditListSchema,
  BUYING,
  comparisonReportSchema,
  mySubscriptionSchema,
  PAYMENT_MODE,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { CreemGateway } from '@quaerentor/modules/billing'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { type CreemDelivery, CreemStub } from '../../../../packages/modules/test/support/creem-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The comparison with the gateway through the API's route (task 17.12), with Creem's adapter and the stand-in of its API (NOT RECORDED: the stub
// says where its payloads come from).

const SECRET = 'whsec_api_compare'

describe('the comparison of the subscriptions with the gateway, through the API (task 17.12)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const creem = new CreemStub(SECRET)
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
    const test = await createTestDatabase('api_comparison')
    database = test.database
    drop = test.drop
    await cognito.start()
    const gateway = new CreemGateway(
      { environment: PAYMENT_MODE.Test, apiKey: 'creem_test_api', webhookSecret: SECRET, apiUrl: 'https://creem.stub' },
      creem.send
    )
    app = await createApp(
      { logger: false },
      testServices({ database, identity: stubIdentity(cognito), queue, gateway })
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

  it('brings a user’s subscriptions to the gateway’s state when an admin starts it, leaves a lost answer as it was, and is a line of the audit log', async () => {
    await call(OWNER, 'PUT', '/admin/billing/buying', { position: BUYING.Everyone, tagId: null })
    const id = await buy(ANN)
    // The renewal is made at the gateway and its webhook never comes
    const renewed = new Date(Date.now() + 1000)
    creem.happen(id, 'subscription.paid', renewed)
    const before = await database.subscription.findFirstOrThrow({ where: { gatewaySubscriptionId: id } })

    expect((await call(ANN, 'POST', `/admin/users/${ANN.id}/subscription-comparison`)).status).toBe(403)
    creem.failNext = { status: 503, message: 'down' }
    const down = await call(SELLER, 'POST', `/admin/users/${ANN.id}/subscription-comparison`)
    expect(comparisonReportSchema.parse(down.body)).toMatchObject({ checked: 0, repaired: 0, unreached: 1 })
    expect(await database.subscription.findFirstOrThrow({ where: { gatewaySubscriptionId: id } })).toEqual(before)

    const compared = await call(SELLER, 'POST', `/admin/users/${ANN.id}/subscription-comparison`)

    expect(compared.status).toBe(200)
    expect(comparisonReportSchema.parse(compared.body)).toEqual({
      checked: 1,
      repaired: 1,
      serviceOnly: 0,
      gatewayOnly: 0,
      unreached: 0
    })
    const after = await database.subscription.findFirstOrThrow({ where: { gatewaySubscriptionId: id } })
    expect((after.periodEnd?.getTime() ?? 0) - (before.periodEnd?.getTime() ?? 0)).toBe(30 * 24 * 60 * 60 * 1000)
    expect(await planOf(ANN)).toBe('plus')
    // A second one changes nothing
    const again = await call(SELLER, 'POST', `/admin/users/${ANN.id}/subscription-comparison`)
    expect(comparisonReportSchema.parse(again.body)).toMatchObject({ checked: 1, repaired: 0 })
    expect(await database.subscription.findFirstOrThrow({ where: { gatewaySubscriptionId: id } })).toEqual(after)

    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.BillingCompare })).body
    )
    expect(log.entries[0]).toMatchObject({ action: AUDIT_ACTION.BillingCompare, target: { type: 'user', id: ANN.id } })
  })

  it('reads no subscription of a user who has none, and refuses a request that is not a user’s id', async () => {
    expect(
      comparisonReportSchema.parse((await call(SELLER, 'POST', `/admin/users/${BOB.id}/subscription-comparison`)).body)
    ).toMatchObject({
      checked: 0,
      repaired: 0
    })
    expect((await call(SELLER, 'POST', '/admin/users/not-an-id/subscription-comparison')).status).toBe(400)
  })
})
