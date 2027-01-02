import type { INestApplication } from '@nestjs/common'
import {
  adminPlansSchema,
  AUDIT_ACTION,
  auditListSchema,
  PERMISSION,
  plansSchema,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

describe("the API's plans and prices (task 17.2)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let OWNER: SignedInUser
  let MANAGER: SignedInUser
  let DEFAULTS_ONLY: SignedInUser
  let ANN: SignedInUser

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

  const adminPlans = async (user: SignedInUser): Promise<ReturnType<typeof adminPlansSchema.parse>['plans']> =>
    adminPlansSchema.parse((await call(user, 'GET', '/admin/plans')).body).plans
  const publicIds = async (): Promise<string[]> =>
    plansSchema.parse((await call(null, 'GET', '/plans')).body).plans.map(({ id }) => id)

  async function adminWith(email: string, permissions: string[]): Promise<SignedInUser> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: `role of ${email}`, permissions })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return user
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_plans')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    MANAGER = await adminWith('manager@example.com', [PERMISSION.PlansManage])
    DEFAULTS_ONLY = await adminWith('defaults@example.com', [PERMISSION.DefaultsManage])
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('shows everyone the three plans that are shown with their limits and prices, in order, and the list is never cached', async () => {
    const answer = await call(null, 'GET', '/plans')

    expect(answer.status).toBe(200)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    const { plans } = plansSchema.parse(answer.body)
    expect(plans.map(({ id, name }) => `${id}:${name}`)).toEqual(['free:Free', 'plus:Plus', 'pro:Pro'])
    expect(plans.map(({ prices }) => [prices.month?.amountCents ?? null, prices.year?.amountCents ?? null])).toEqual([
      [null, null],
      [300, 1800],
      [700, 4200]
    ])
    expect(plans.map(({ limits }) => limits.bots)).toEqual([1, 2, 5])
    expect((await call(ANN, 'GET', '/plans')).body).toEqual(answer.body)
  })

  it('is closed to an admin without plans.manage, to a user and to a visitor', async () => {
    for (const user of [DEFAULTS_ONLY, ANN]) {
      expect((await call(user, 'GET', '/admin/plans')).status).toBe(403)
      expect((await call(user, 'PUT', '/admin/plans/plus', { name: 'X', visible: true })).status).toBe(403)
      expect((await call(user, 'PUT', '/admin/plans/plus/prices', { monthCents: 1, yearCents: 1 })).status).toBe(403)
      expect((await call(user, 'PUT', '/admin/plans-order', { ids: ['pro', 'plus', 'free', 'custom'] })).status).toBe(
        403
      )
    }
    expect((await call(null, 'GET', '/admin/plans')).status).toBe(401)
    expect((await adminPlans(OWNER)).map(({ name }) => name)).toEqual(['Free', 'Plus', 'Pro', 'Contact sales'])
  })

  it('reads the catalog for the admin with the limits, the current prices and whether the plan is paid for', async () => {
    const plans = await adminPlans(MANAGER)

    expect(plans.map(({ id, paid, position }) => [id, paid, position])).toEqual([
      ['free', false, 1],
      ['plus', true, 2],
      ['pro', true, 3],
      ['custom', false, 4]
    ])
    expect(plans[1]?.prices.month).toMatchObject({ amountCents: 300, currency: 'USD', atGateway: false })
    expect(plans[0]?.prices).toEqual({ month: null, year: null })
  })

  it('renames and hides a plan, which the website follows at once, and writes the change into the audit log', async () => {
    const changed = await call(MANAGER, 'PUT', '/admin/plans/pro', { name: 'Professional', visible: false })

    expect(changed.status).toBe(200)
    expect(changed.body).toMatchObject({ plan: { id: 'pro', name: 'Professional', visible: false } })
    expect(await publicIds()).toEqual(['free', 'plus'])
    expect((await adminPlans(MANAGER)).map(({ id }) => id)).toEqual(['free', 'plus', 'pro', 'custom'])
    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.PlanChange, target: 'pro' })).body
    )
    expect(log.entries).toHaveLength(1)
    expect(log.entries[0]).toMatchObject({
      change: { name: 'Professional', visible: false },
      actor: { email: 'manager@example.com' },
      target: { type: 'plan' }
    })
    await call(MANAGER, 'PUT', '/admin/plans/pro', { name: 'Pro', visible: true })
  })

  it('refuses a name that is empty or too long, a plan that is not there and a body with more in it', async () => {
    for (const body of [
      { name: '  ', visible: true },
      { name: 'x'.repeat(41), visible: true },
      { name: 'A' },
      { name: 'A', visible: true, extra: 1 }
    ]) {
      expect((await call(MANAGER, 'PUT', '/admin/plans/plus', body)).status).toBe(400)
    }
    expect((await call(MANAGER, 'PUT', '/admin/plans/gone', { name: 'Gone', visible: true })).status).toBe(404)
    expect((await adminPlans(MANAGER))[1]?.name).toBe('Plus')
  })

  it('puts the plans in a new order, refuses a list that does not name each plan once, and the website follows', async () => {
    const reordered = await call(MANAGER, 'PUT', '/admin/plans-order', { ids: ['free', 'pro', 'plus', 'custom'] })

    expect(reordered.status).toBe(200)
    expect(await publicIds()).toEqual(['free', 'pro', 'plus'])
    for (const ids of [
      ['free', 'pro', 'custom'],
      ['free', 'free', 'pro', 'custom'],
      ['free', 'pro', 'gone', 'custom']
    ]) {
      expect((await call(MANAGER, 'PUT', '/admin/plans-order', { ids })).status).toBe(409)
    }
    expect((await call(MANAGER, 'PUT', '/admin/plans-order', { ids: [] })).status).toBe(400)
    expect(await publicIds()).toEqual(['free', 'pro', 'plus'])
    await call(MANAGER, 'PUT', '/admin/plans-order', { ids: ['free', 'plus', 'pro', 'custom'] })
    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.PlanOrder })).body
    )
    expect(log.entries).toHaveLength(2)
  })

  it('makes a new price of a changed one, keeps the old one for the subscriptions that hold it, and leaves the other period alone', async () => {
    const before = (await adminPlans(MANAGER))[1]?.prices
    const oldMonth = await database.planPrice.findFirstOrThrow({
      where: { planId: 'plus', period: 'month', retiredAt: null }
    })

    const changed = await call(MANAGER, 'PUT', '/admin/plans/plus/prices', { monthCents: 400, yearCents: 1800 })

    expect(changed.status).toBe(200)
    const prices = (await adminPlans(MANAGER))[1]?.prices
    expect(prices?.month).toMatchObject({ amountCents: 400, atGateway: false })
    expect(prices?.month?.id).not.toBe(before?.month?.id)
    expect(prices?.year).toEqual(before?.year)
    expect((await database.planPrice.findUniqueOrThrow({ where: { id: oldMonth.id } })).amountCents).toBe(300)
    expect((await database.planPrice.findUniqueOrThrow({ where: { id: oldMonth.id } })).retiredAt).not.toBeNull()
    expect(plansSchema.parse((await call(null, 'GET', '/plans')).body).plans[1]?.prices.month?.amountCents).toBe(400)
    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.PlanPrices, target: 'plus' })).body
    )
    expect(log.entries.map(({ change }) => change)).toEqual([{ monthCents: 400, yearCents: 1800 }])
  })

  it('refuses a price that is not whole cents, is zero or too dear, and the free plan, which has none', async () => {
    for (const body of [
      { monthCents: 0, yearCents: 100 },
      { monthCents: 99, yearCents: 1800 },
      { monthCents: 3.5, yearCents: 100 },
      { monthCents: 100, yearCents: 1_000_001 },
      { monthCents: 100 },
      { monthCents: 100, yearCents: 100, currency: 'EUR' }
    ]) {
      expect((await call(MANAGER, 'PUT', '/admin/plans/plus/prices', body)).status).toBe(400)
    }
    expect((await call(MANAGER, 'PUT', '/admin/plans/free/prices', { monthCents: 100, yearCents: 600 })).status).toBe(
      409
    )
    expect((await call(MANAGER, 'PUT', '/admin/plans/gone/prices', { monthCents: 100, yearCents: 600 })).status).toBe(
      404
    )
    expect((await adminPlans(MANAGER))[1]?.prices.month?.amountCents).toBe(400)
  })

  it('sets the limits of a plan with plans.manage, which the page Defaults shows and the website follows, and refuses defaults.manage alone on this route', async () => {
    const limits = { ...(await adminPlans(MANAGER))[1]?.limits, bots: 6, topicsPerBot: 11 }

    expect((await call(DEFAULTS_ONLY, 'PUT', '/admin/plans/plus/limits', limits)).status).toBe(403)
    expect((await call(MANAGER, 'PUT', '/admin/plans/plus/limits', limits)).body).toEqual({ changed: true })

    const plus = plansSchema.parse((await call(null, 'GET', '/plans')).body).plans.find(({ id }) => id === 'plus')
    expect(plus?.limits).toMatchObject({ bots: 6, topicsPerBot: 11 })
    const defaults = (await call(DEFAULTS_ONLY, 'GET', '/admin/defaults')).body as {
      plans: { id: string; limits: { bots: number } }[]
    }
    expect(defaults.plans.find(({ id }) => id === 'plus')?.limits.bots).toBe(6)
    expect((await call(MANAGER, 'PUT', '/admin/plans/gone/limits', limits)).status).toBe(404)
    expect((await call(MANAGER, 'PUT', '/admin/plans/plus/limits', { ...limits, bots: -1 })).status).toBe(400)
  })
})
