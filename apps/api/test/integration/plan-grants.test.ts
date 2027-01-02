import type { INestApplication } from '@nestjs/common'
import {
  adminUserDetailSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  auditListSchema,
  BUYING,
  PAYMENT_MODE,
  PERMISSION,
  roleSchema,
  usageSchema,
  userPlanGrantsSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { BILLING_JOBS, type BillingJobs, CreemGateway, NoPaymentGateway } from '@quaerentor/modules/billing'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { type CreemDelivery, CreemStub } from '../../../../packages/modules/test/support/creem-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const SECRET = 'whsec_api_test'
const HOUR_MS = 60 * 60 * 1000

describe('the free subscription through the API (task 17.6)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const creem = new CreemStub(SECRET, undefined, 'live')
  let OWNER: SignedInUser
  let MANAGER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser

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
  const grants = async (user: SignedInUser): Promise<ReturnType<typeof userPlanGrantsSchema.parse>> =>
    userPlanGrantsSchema.parse((await call(MANAGER, 'GET', `/admin/users/${user.id}/plan-grants`)).body)
  const limitsOf = async (user: SignedInUser): Promise<ReturnType<typeof usageSchema.parse>> =>
    usageSchema.parse((await call(user, 'GET', '/account/limits')).body)
  const give = (user: SignedInUser, plan: string, endsAt: string | null = null): ReturnType<typeof call> =>
    call(MANAGER, 'POST', `/admin/users/${user.id}/plan-grants`, { plan, endsAt })

  async function adminWith(email: string, permissions: string[]): Promise<SignedInUser> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: `role of ${email}`, permissions })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return user
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_plan_grants')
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
    MANAGER = await adminWith('manager@example.com', [PERMISSION.PlansManage, PERMISSION.UsersView])
    VIEWER = await adminWith('viewer@example.com', [PERMISSION.UsersView])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    const buying = await signedInWithSecondFactor(url, cognito, 'seller@example.com')
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'seller', permissions: [PERMISSION.BuyingManage] })).body
    )
    await call(OWNER, 'PUT', `/admin/admins/${buying.id}/roles/${role.id}`)
    expect(
      (await call(buying, 'PUT', '/admin/billing/buying', { position: BUYING.Everyone, tagId: null })).status
    ).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('is behind plans.manage, a signed-in admin, and a user that is there', async () => {
    const path = `/admin/users/${ANN.id}/plan-grants`

    expect((await call(null, 'GET', path)).status).toBe(401)
    expect((await call(VIEWER, 'GET', path)).status).toBe(403)
    expect((await call(VIEWER, 'POST', path, { plan: 'pro', endsAt: null })).status).toBe(403)
    expect((await call(ANN, 'DELETE', `${path}/${ANN.id}`)).status).toBe(403)
    expect((await call(VIEWER, 'DELETE', `${path}/${ANN.id}`)).status).toBe(403)
    expect((await call(MANAGER, 'GET', '/admin/users/00000000-0000-4000-8000-0000000000ff/plan-grants')).status).toBe(
      404
    )
    expect((await call(MANAGER, 'GET', '/admin/users/not-an-id/plan-grants')).status).toBe(400)
    expect(await grants(ANN)).toEqual({ plan: 'free', inForce: null, history: [] })
  })

  it('gives the limits of the plan during the gift and those of Free after its end, which the job of the billing ends by itself', async () => {
    const end = new Date(Date.now() + HOUR_MS).toISOString()
    expect((await limitsOf(ANN)).limits.bots).toBe(1)

    const given = await give(ANN, 'pro', end)

    expect(given.status).toBe(201)
    expect(userPlanGrantsSchema.parse(given.body)).toMatchObject({ plan: 'pro', inForce: { plan: 'pro', endsAt: end } })
    expect(await limitsOf(ANN)).toMatchObject({ plan: 'pro', limits: { bots: 5 } })
    expect(adminUserDetailSchema.parse((await call(MANAGER, 'GET', `/admin/users/${ANN.id}`)).body).user.plan).toBe(
      'pro'
    )

    // Its end comes: nobody looks, the job runs
    await database.planGrant.updateMany({
      where: { userId: ANN.id },
      data: { startsAt: new Date(Date.now() - 2 * HOUR_MS), endsAt: new Date(Date.now() - HOUR_MS) }
    })
    await app.get<BillingJobs>(BILLING_JOBS).run()

    expect(await limitsOf(ANN)).toMatchObject({ plan: 'free', limits: { bots: 1 } })
    expect(await grants(ANN)).toMatchObject({
      plan: 'free',
      inForce: null,
      history: [{ plan: 'pro', endReason: 'expired' }]
    })
  })

  it('writes the gift and the taking back into the audit log, and takes a plan back once', async () => {
    const given = userPlanGrantsSchema.parse((await give(ANN, 'plus')).body)
    const grantId = given.inForce?.id ?? ''
    expect(await limitsOf(ANN)).toMatchObject({ plan: 'plus' })

    const taken = await call(MANAGER, 'DELETE', `/admin/users/${ANN.id}/plan-grants/${grantId}`)

    expect(taken.status).toBe(200)
    expect(userPlanGrantsSchema.parse(taken.body)).toMatchObject({ plan: 'free', inForce: null })
    expect(await limitsOf(ANN)).toMatchObject({ plan: 'free' })
    expect((await call(MANAGER, 'DELETE', `/admin/users/${ANN.id}/plan-grants/${grantId}`)).status).toBe(404)
    expect((await call(MANAGER, 'DELETE', `/admin/users/${BOB.id}/plan-grants/${grantId}`)).status).toBe(404)
    const gifts = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.UserPlanGive })).body
    )
    expect(gifts.entries.map(({ change }) => change)).toEqual([
      { plan: 'plus', endsAt: null },
      { plan: 'pro', endsAt: expect.any(String) as string }
    ])
    const backs = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.UserPlanTakeBack })).body
    )
    expect(backs.entries.map(({ change }) => change)).toEqual([{ grantId }])
  })

  it('refuses the Free plan, an end that is not ahead, a plan that is not there and a body with more in it', async () => {
    const path = `/admin/users/${BOB.id}/plan-grants`
    const past = new Date(Date.now() - HOUR_MS).toISOString()

    expect((await give(BOB, 'free')).body).toMatchObject({ code: API_ERROR_CODE.PlanGrantFreePlan })
    expect((await give(BOB, 'pro', past)).status).toBe(409)
    expect((await give(BOB, 'pro', past)).body).toMatchObject({ code: API_ERROR_CODE.PlanGrantEndPast })
    expect((await give(BOB, 'gold')).status).toBe(404)
    expect((await call(MANAGER, 'POST', path, { plan: 'pro', endsAt: null, extra: 1 })).status).toBe(400)
    expect((await call(MANAGER, 'POST', path, { plan: 'pro', endsAt: 'soon' })).status).toBe(400)
    expect((await call(MANAGER, 'POST', path, { plan: 'pro' })).status).toBe(400)
    expect((await grants(BOB)).history).toEqual([])
  })

  it('leaves a user who pays already a case of its own: not given what they pay for, given a bigger plan that no event of their subscription undoes', async () => {
    const checkout = await call(BOB, 'POST', '/billing/checkout', { planId: 'plus', period: 'month' })
    expect(checkout.status).toBe(200)
    const checkoutId = [...creem.checkouts.values()].at(-1)?.request_id ?? ''
    expect(await post(creem.pay(checkoutId))).toBe(200)
    await settled()
    const subscriptionId = creem.subscriptionOf(checkoutId)?.id ?? ''
    expect((await limitsOf(BOB)).plan).toBe('plus')

    expect((await give(BOB, 'plus')).body).toMatchObject({ code: API_ERROR_CODE.PlanGrantAlreadyPaying })
    expect((await give(BOB, 'custom')).status).toBe(409)
    expect((await give(BOB, 'pro')).status).toBe(201)
    expect((await limitsOf(BOB)).plan).toBe('pro')
    // Never charged for what is free: no checkout, and no change to a plan the gift covers
    expect((await call(BOB, 'POST', '/billing/checkout', { planId: 'pro', period: 'month' })).status).toBe(409)
    expect((await call(BOB, 'PUT', '/billing/subscription', { planId: 'pro', period: 'month' })).body).toMatchObject({
      code: API_ERROR_CODE.PlanGiven
    })
    // The subscription goes on: a renewal, then the end of it, and the gift stays
    expect(await post(creem.happen(subscriptionId, 'subscription.paid'))).toBe(200)
    await settled()
    expect((await call(BOB, 'DELETE', '/billing/subscription')).status).toBe(200)
    expect((await limitsOf(BOB)).plan).toBe('pro')
  })
})
