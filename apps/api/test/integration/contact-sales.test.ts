import type { INestApplication } from '@nestjs/common'
import {
  adminUserDetailSchema,
  AUDIT_ACTION,
  auditListSchema,
  PERMISSION,
  plansSchema,
  roleSchema,
  salesRequestsSchema,
  usageSchema,
  userPlanGrantsSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { AddressLimit } from '@quaerentor/modules/http'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const FORM = { name: 'Dana', email: 'dana@example.org', message: 'We would like forty bots for our newsroom.' }

describe('the plan "Contact sales" through the API (task 17.10)', () => {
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
  let clock = Date.parse('2027-01-10T10:00:00Z')

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown,
    address = '203.0.113.7'
  ): Promise<{ status: number; body: unknown; headers: Headers }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': address,
        ...(user && { cookie: user.cookie })
      },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json().catch(() => ({})), headers: response.headers }
  }

  const waiting = async (): Promise<ReturnType<typeof salesRequestsSchema.parse>['requests']> =>
    salesRequestsSchema.parse((await call(MANAGER, 'GET', '/admin/sales-requests')).body).requests
  const publicIds = async (): Promise<string[]> =>
    plansSchema.parse((await call(null, 'GET', '/plans')).body).plans.map(({ id }) => id)
  const showCard = (visible: boolean): Promise<{ status: number }> =>
    call(MANAGER, 'PUT', '/admin/plans/custom', { name: 'Contact sales', visible })

  async function adminWith(email: string, permissions: string[]): Promise<SignedInUser> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: `role of ${email}`, permissions })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return user
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_contact_sales')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        queue,
        // The sendings of an open form: two a minute for an address, counted on a clock that the test moves
        addressLimit: new AddressLimit(
          { now: () => new Date(clock) },
          { pagesPerMinute: 1000, requestsPerMinute: 1000, submissionsPerMinute: 2 }
        )
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    MANAGER = await adminWith('manager@example.com', [PERMISSION.PlansManage, PERMISSION.UsersView])
    DEFAULTS_ONLY = await adminWith('defaults@example.com', [PERMISSION.DefaultsManage])
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('hides the card by default: the website’s list has no Contact sales, and the form is closed', async () => {
    expect(await publicIds()).toEqual(['free', 'plus', 'pro'])

    const refused = await call(null, 'POST', '/plans/contact', FORM)

    expect(refused.status).toBe(404)
    expect(await database.salesRequest.count()).toBe(0)
  })

  it('shows the card after an admin’s switch, and takes the form from a visitor who is not signed in', async () => {
    expect(await showCard(true)).toMatchObject({ status: 200 })
    expect(await publicIds()).toEqual(['free', 'plus', 'pro', 'custom'])

    const sent = await call(null, 'POST', '/plans/contact', FORM)

    expect(sent.status).toBe(200)
    expect(sent.body).toEqual({ sent: true })
    expect(sent.headers.get('cache-control')).toBe('no-store')
    const [request, ...others] = await waiting()
    expect(others).toEqual([])
    expect(request).toMatchObject(FORM)
  })

  it('refuses what is empty, too long, not an address or more than the form has, and keeps nothing of it', async () => {
    clock += 60_000
    // A refused body counts against the address like any sending, so each is sent from an address of its own
    for (const [index, body] of [
      { ...FORM, name: '  ' },
      { ...FORM, name: 'x'.repeat(101) },
      { ...FORM, message: 'x'.repeat(2001) },
      { ...FORM, email: 'dana' },
      { ...FORM, plan: 'pro' },
      {}
    ].entries()) {
      expect((await call(null, 'POST', '/plans/contact', body, `192.0.2.${String(index + 1)}`)).status).toBe(400)
    }
    expect(await waiting()).toHaveLength(1)
  })

  it('limits the sendings of one address to a few a minute with Retry-After, counts another address by itself, and lets the first send again after the minute', async () => {
    clock += 60_000
    expect((await call(null, 'POST', '/plans/contact', FORM, '198.51.100.1')).status).toBe(200)
    expect((await call(null, 'POST', '/plans/contact', FORM, '198.51.100.1')).status).toBe(200)

    const third = await call(null, 'POST', '/plans/contact', FORM, '198.51.100.1')

    expect(third.status).toBe(429)
    expect(third.headers.get('retry-after')).toBe('60')
    expect(third.body).toMatchObject({ code: 'too_many_attempts' })
    expect((await call(null, 'POST', '/plans/contact', FORM, '198.51.100.2')).status).toBe(200)
    clock += 60_000
    expect((await call(null, 'POST', '/plans/contact', FORM, '198.51.100.1')).status).toBe(200)
  })

  it('shows the requests only to plans.manage, and deletes a request with an audit line that names no word of it', async () => {
    for (const user of [DEFAULTS_ONLY, ANN]) {
      expect((await call(user, 'GET', '/admin/sales-requests')).status).toBe(403)
    }
    expect((await call(null, 'GET', '/admin/sales-requests')).status).toBe(401)
    const [first] = await waiting()
    expect((await call(DEFAULTS_ONLY, 'DELETE', `/admin/sales-requests/${first?.id ?? ''}`)).status).toBe(403)
    const before = (await waiting()).length

    const deleted = await call(MANAGER, 'DELETE', `/admin/sales-requests/${first?.id ?? ''}`)

    expect(deleted.status).toBe(200)
    expect(salesRequestsSchema.parse(deleted.body).requests).toHaveLength(before - 1)
    expect((await call(MANAGER, 'DELETE', `/admin/sales-requests/${first?.id ?? ''}`)).status).toBe(404)
    expect((await call(MANAGER, 'DELETE', '/admin/sales-requests/not-an-id')).status).toBe(400)
    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.SalesRequestDelete })).body
    )
    expect(log.entries).toHaveLength(1)
    expect(JSON.stringify(log.entries)).not.toContain('dana@example.org')
    expect(JSON.stringify(log.entries)).not.toContain('forty bots')
  })

  it('gives a customer the custom plan, which an admin then raises for them, and writes it into the audit log', async () => {
    const path = `/admin/users/${ANN.id}/plan-grants`
    expect((await call(DEFAULTS_ONLY, 'POST', path, { plan: 'custom', endsAt: null })).status).toBe(403)
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body)).toMatchObject({
      plan: 'free',
      limits: { bots: 1 }
    })

    const given = await call(MANAGER, 'POST', path, { plan: 'custom', endsAt: null })

    expect(given.status).toBe(201)
    expect(userPlanGrantsSchema.parse(given.body)).toMatchObject({
      plan: 'custom',
      inForce: { plan: 'custom', endsAt: null }
    })
    expect(adminUserDetailSchema.parse((await call(MANAGER, 'GET', `/admin/users/${ANN.id}`)).body).user.plan).toBe(
      'custom'
    )
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body)).toMatchObject({
      plan: 'custom',
      limits: { bots: 1 }
    })
    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.UserPlanGive })).body
    )
    expect(log.entries.map(({ change }) => change)).toEqual([{ plan: 'custom', endsAt: null }])
  })

  it('refuses a plan that is not in the catalog, a user that is not there and a body with more in it, and the custom plan has no price', async () => {
    const path = `/admin/users/${ANN.id}/plan-grants`
    expect((await call(MANAGER, 'POST', path, { plan: 'gold', endsAt: null })).status).toBe(404)
    expect(
      (
        await call(MANAGER, 'POST', '/admin/users/00000000-0000-4000-8000-0000000000ff/plan-grants', {
          plan: 'pro',
          endsAt: null
        })
      ).status
    ).toBe(404)
    expect((await call(MANAGER, 'POST', path, { plan: 'pro', endsAt: null, extra: 1 })).status).toBe(400)
    expect(
      (await call(MANAGER, 'POST', '/admin/users/not-an-id/plan-grants', { plan: 'pro', endsAt: null })).status
    ).toBe(400)
    expect(
      (await call(MANAGER, 'PUT', '/admin/plans/custom/prices', { monthCents: 500, yearCents: 3000 })).status
    ).toBe(409)
    // The paid plan for nothing: Ann is on Pro, and nothing was asked of the gateway
    expect((await call(MANAGER, 'POST', path, { plan: 'pro', endsAt: null })).status).toBe(201)
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).plan).toBe('pro')
  })

  it('hides the card again with the same switch, and the form closes with it', async () => {
    await showCard(false)

    expect(await publicIds()).toEqual(['free', 'plus', 'pro'])
    expect((await call(null, 'POST', '/plans/contact', FORM, '198.51.100.9')).status).toBe(404)
  })
})
