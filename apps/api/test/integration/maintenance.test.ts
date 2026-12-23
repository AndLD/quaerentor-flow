import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  MAINTENANCE_STATUS,
  maintenanceStateSchema,
  type NotificationList,
  PERMISSION,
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

const HOUR = 3_600_000
const inHours = (hours: number): string => new Date(Date.now() + hours * HOUR).toISOString()

describe("the API's maintenance mode (task 14.6)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let OWNER: SignedInUser
  let MANAGER: SignedInUser
  let OTHER_ADMIN: SignedInUser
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

  const stateOf = async (user: SignedInUser | null = null): Promise<ReturnType<typeof maintenanceStateSchema.parse>> =>
    maintenanceStateSchema.parse((await call(user, 'GET', '/site/maintenance')).body)
  const start = (user: SignedInUser, body: unknown = {}): ReturnType<typeof call> =>
    call(user, 'PUT', '/admin/maintenance', body)
  const end = (user: SignedInUser): ReturnType<typeof call> => call(user, 'DELETE', '/admin/maintenance')
  /** How many notifications of each kind of the maintenance a user has. */
  const told = async (user: SignedInUser): Promise<Record<string, number>> => {
    const kinds = ((await call(user, 'POST', '/notifications/search', {})).body as NotificationList).items
      .map(({ kind }) => kind)
      .filter((kind) => kind.startsWith('service.maintenance'))
    return Object.fromEntries(
      ['announced', 'started', 'ended', 'cancelled'].map((stage) => [
        stage,
        kinds.filter((kind) => kind === `service.maintenance_${stage}`).length
      ])
    )
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_maintenance')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    MANAGER = await signedInWithSecondFactor(url, cognito, 'manager@example.com')
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'managers', permissions: [PERMISSION.MaintenanceManage] }))
        .body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${MANAGER.id}/roles/${role.id}`)).status).toBe(200)
    OTHER_ADMIN = await signedInWithSecondFactor(url, cognito, 'other@example.com')
    const others = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'others', permissions: [PERMISSION.UsersView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${OTHER_ADMIN.id}/roles/${others.id}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterEach(async () => {
    await database.maintenance.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('is off by default, open to everyone to read and never cached', async () => {
    const answer = await call(null, 'GET', '/site/maintenance')
    expect(answer.status).toBe(200)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(maintenanceStateSchema.parse(answer.body)).toEqual({ status: 'off', startsAt: null, expectedEnd: null })
  })

  it('is closed to the admin without the permission, and to a user and a visitor', async () => {
    expect((await start(OTHER_ADMIN)).status).toBe(403)
    expect((await start(ANN)).status).toBe(403)
    expect((await call(null, 'PUT', '/admin/maintenance', {})).status).toBe(401)
    expect((await end(OTHER_ADMIN)).status).toBe(403)
    expect(await stateOf()).toMatchObject({ status: MAINTENANCE_STATUS.Off })
  })

  it('starts at once: every change of a user is refused with 503, reads and the sign-in and the admin area go on', async () => {
    const started = await start(MANAGER, { expectedEnd: inHours(2) })
    expect(started.status).toBe(200)
    expect(await stateOf()).toMatchObject({ status: MAINTENANCE_STATUS.Active })

    const refused = await call(ANN, 'PUT', '/account/keys/tavily', { key: 'x' })
    expect(refused.status).toBe(503)
    expect(refused.body).toMatchObject({ code: API_ERROR_CODE.Maintenance })
    expect(refused.headers.get('retry-after')).toBe('300')
    expect((await call(ANN, 'PATCH', '/account', { name: 'Ann' })).status).toBe(503)
    expect(
      (await call(null, 'POST', '/sign-up', { email: 'new@example.com', password: 'a-long-password-1' })).status
    ).toBe(503)

    expect((await call(ANN, 'GET', '/account')).status).toBe(200)
    expect((await call(null, 'GET', '/site/maintenance')).status).toBe(200)
    // An admin signs in during the maintenance, to end it, and marks what they have read
    const again = await signedInWithSecondFactor(url, cognito, 'late-admin@example.com')
    expect((await call(again, 'POST', '/notifications/search', {})).status).toBe(200)
    expect((await call(OWNER, 'GET', '/admin/roles')).status).toBe(200)
    expect(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'during', permissions: [PERMISSION.UsersView] })).status
    ).toBe(200)
  })

  it('ends at once for the manager, who is the only one to switch it: the changes of users go through again', async () => {
    await start(MANAGER)
    expect((await call(ANN, 'PATCH', '/account', { name: 'Ann' })).status).toBe(503)

    const ended = await end(MANAGER)

    expect(ended.status).toBe(200)
    expect(maintenanceStateSchema.parse(ended.body).status).toBe(MAINTENANCE_STATUS.Off)
    expect((await call(ANN, 'PATCH', '/account', { name: 'Ann' })).status).toBe(200)
  })

  it('announces a start to come: nothing is refused until then, the time is public, and a cancel undoes it', async () => {
    const startsAt = inHours(3)
    const expectedEnd = inHours(5)
    expect((await start(MANAGER, { startsAt, expectedEnd })).status).toBe(200)

    expect(await stateOf()).toEqual({ status: MAINTENANCE_STATUS.Scheduled, startsAt, expectedEnd })
    expect((await call(ANN, 'PATCH', '/account', { name: 'Ann' })).status).toBe(200)

    expect((await end(MANAGER)).status).toBe(200)
    expect(await stateOf()).toEqual({ status: MAINTENANCE_STATUS.Off, startsAt: null, expectedEnd: null })
  })

  it('tells every user of the announcement, the cancellation and the end, once each', async () => {
    const before = await told(ANN)
    await start(MANAGER, { startsAt: inHours(1) })
    await end(MANAGER)
    await start(MANAGER)
    await end(MANAGER)

    const after = await told(ANN)
    expect(Object.entries(after).map(([stage, count]) => [stage, count - (before[stage] ?? 0)])).toEqual([
      ['announced', 1],
      ['started', 1],
      ['ended', 1],
      ['cancelled', 1]
    ])
  })

  it('refuses a second start, an end with none, and times that cannot be', async () => {
    expect((await end(MANAGER)).body).toMatchObject({ code: API_ERROR_CODE.MaintenanceNone })
    expect((await end(MANAGER)).status).toBe(409)
    await start(MANAGER, { startsAt: inHours(1) })
    const second = await start(MANAGER)
    expect([second.status, second.body]).toEqual([
      409,
      expect.objectContaining({ code: API_ERROR_CODE.MaintenanceExists })
    ])
    await end(MANAGER)

    for (const body of [
      { startsAt: inHours(-2) },
      { startsAt: inHours(24 * 90) },
      { startsAt: inHours(2), expectedEnd: inHours(1) },
      { startsAt: 'soon' },
      { extra: true }
    ]) {
      const refused = await start(MANAGER, body)
      expect(refused.status).toBe(400)
    }
    expect((await start(MANAGER, { startsAt: inHours(-2) })).body).toMatchObject({
      code: API_ERROR_CODE.MaintenanceTimeRefused
    })
    expect(await stateOf()).toMatchObject({ status: MAINTENANCE_STATUS.Off })
  })

  it('keeps every start and end in the audit log, and a refused one out of it', async () => {
    const count = (action: string): Promise<number> => database.auditEntry.count({ where: { action } })
    const [starts, ends] = [await count(AUDIT_ACTION.MaintenanceStart), await count(AUDIT_ACTION.MaintenanceEnd)]
    await start(OTHER_ADMIN)
    await end(MANAGER)
    expect([await count(AUDIT_ACTION.MaintenanceStart), await count(AUDIT_ACTION.MaintenanceEnd)]).toEqual([
      starts,
      ends
    ])

    await start(MANAGER, { expectedEnd: inHours(1) })
    await end(MANAGER)

    expect([await count(AUDIT_ACTION.MaintenanceStart), await count(AUDIT_ACTION.MaintenanceEnd)]).toEqual([
      starts + 1,
      ends + 1
    ])
    const entry = await database.auditEntry.findFirst({
      where: { action: AUDIT_ACTION.MaintenanceStart },
      orderBy: { at: 'desc' }
    })
    expect(entry).toMatchObject({ actorId: MANAGER.id, targetType: 'maintenance', targetId: null })
  })
})
