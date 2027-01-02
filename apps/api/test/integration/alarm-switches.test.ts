import type { INestApplication } from '@nestjs/common'
import {
  ALARM_KIND_IDS,
  ALARM_KINDS_OFF_AT_FIRST,
  alarmSwitchesOffSchema,
  alarmSwitchesSchema,
  AUDIT_ACTION,
  auditListSchema,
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

describe("the API's switches of the alarm chat (I-245)", () => {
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

  const set = (user: SignedInUser | null, kind: string, enabled: boolean): ReturnType<typeof call> =>
    call(user, 'PUT', `/admin/alarm-switches/${kind}`, { enabled })
  const off = async (): Promise<string[]> =>
    alarmSwitchesOffSchema.parse((await call(null, 'GET', '/alarm-switches')).body).off

  beforeAll(async () => {
    const test = await createTestDatabase('api_alarm_switches')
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
      (await call(OWNER, 'POST', '/admin/roles', { name: 'alarm keepers', permissions: [PERMISSION.AlarmsManage] }))
        .body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${MANAGER.id}/roles/${role.id}`)).status).toBe(200)
    OTHER_ADMIN = await signedInWithSecondFactor(url, cognito, 'other@example.com')
    const others = roleSchema.parse(
      (
        await call(OWNER, 'POST', '/admin/roles', {
          name: 'everything but alarms',
          permissions: Object.values(PERMISSION).filter((permission) => permission !== PERMISSION.AlarmsManage)
        })
      ).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${OTHER_ADMIN.id}/roles/${others.id}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterEach(async () => {
    await database.alarmSwitch.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('lists every kind of the list, all on at first, to the super-admin role, which holds the permission by the migration', async () => {
    const answer = await call(OWNER, 'GET', '/admin/alarm-switches')

    expect(answer.status).toBe(200)
    const { switches } = alarmSwitchesSchema.parse(answer.body)
    expect(switches.map(({ kind }) => kind)).toEqual(ALARM_KIND_IDS)
    expect(switches.every(({ changedAt, changedBy }) => changedAt === null && changedBy === null)).toBe(true)
    expect(switches.filter(({ enabled }) => !enabled).map(({ kind }) => kind)).toEqual(ALARM_KINDS_OFF_AT_FIRST)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(await off()).toEqual(ALARM_KINDS_OFF_AT_FIRST)
  })

  it('is closed to an admin who holds every permission but alarms.manage, to a user and to a visitor', async () => {
    for (const user of [OTHER_ADMIN, ANN]) {
      expect((await call(user, 'GET', '/admin/alarm-switches')).status).toBe(403)
      expect((await set(user, 'runner_down', false)).status).toBe(403)
    }
    expect((await call(null, 'GET', '/admin/alarm-switches')).status).toBe(401)
    expect((await set(null, 'runner_down', false)).status).toBe(401)
    expect(await off()).toEqual(ALARM_KINDS_OFF_AT_FIRST)
  })

  it('switches a kind off and on for an admin with the permission, and shows who did it last and when', async () => {
    const answer = await set(MANAGER, 'runner_down', false)

    expect(answer.status).toBe(200)
    expect(answer.body).toMatchObject({ kind: 'runner_down', enabled: false, changedBy: 'manager@example.com' })
    const { switches } = alarmSwitchesSchema.parse((await call(MANAGER, 'GET', '/admin/alarm-switches')).body)
    expect(switches.find(({ kind }) => kind === 'runner_down')).toMatchObject({
      enabled: false,
      changedBy: 'manager@example.com'
    })
    expect(switches.filter(({ enabled }) => !enabled)).toHaveLength(1 + ALARM_KINDS_OFF_AT_FIRST.length)

    expect((await set(OWNER, 'runner_down', true)).body).toMatchObject({
      enabled: true,
      changedBy: 'owner@example.com'
    })
    expect(await off()).toEqual(ALARM_KINDS_OFF_AT_FIRST)
  })

  it('refuses a name that is not on the list with 404, and a body that is not one flag with 400', async () => {
    expect((await set(MANAGER, 'not_a_kind', false)).status).toBe(404)
    expect((await set(MANAGER, 'runner.down', false)).status).toBe(404)
    expect((await call(MANAGER, 'PUT', '/admin/alarm-switches/runner_down', { enabled: 'no' })).status).toBe(400)
    expect((await call(MANAGER, 'PUT', '/admin/alarm-switches/runner_down', { enabled: false, extra: 1 })).status).toBe(
      400
    )
    expect(await database.alarmSwitch.count()).toBe(0)
  })

  it('writes each change into the audit log, with the kind and the flag and the admin who made it', async () => {
    await set(MANAGER, 'disk_full', false)
    await set(MANAGER, 'disk_full', true)

    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.AlarmSwitchSet, target: 'disk_full' }))
        .body
    )

    expect(log.entries).toHaveLength(2)
    expect(log.entries.map(({ change }) => change)).toEqual([{ enabled: true }, { enabled: false }])
    expect(
      log.entries.every(({ actor, target }) => actor?.email === 'manager@example.com' && target.type === 'alarm_switch')
    ).toBe(true)
  })

  it('tells the kinds that are off to anyone who asks with no session, in names alone, never cached, and in the order of the list', async () => {
    await set(MANAGER, 'waitlist_joined', false)
    await set(MANAGER, 'site_not_answering', false)
    await set(MANAGER, 'disk_full', false)

    const answer = await call(null, 'GET', '/alarm-switches')

    expect(answer.status).toBe(200)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(answer.body).toEqual({
      off: ['waitlist_joined', 'disk_full', 'site_not_answering', ...ALARM_KINDS_OFF_AT_FIRST]
    })
    // A user reads the same, and nothing about who changed what
    expect((await call(ANN, 'GET', '/alarm-switches')).body).toEqual(answer.body)
  })

  it('does not tell the kinds that were switched on again, nor a row of a kind it does not know', async () => {
    await set(MANAGER, 'runner_down', false)
    await set(MANAGER, 'runner_down', true)
    await database.alarmSwitch.create({
      data: { kind: 'a_kind_of_the_future', enabled: false, changedAt: new Date() }
    })

    expect(await off()).toEqual(ALARM_KINDS_OFF_AT_FIRST)
  })

  it('has no route that opens more than the names: nothing else is answered at the open address', async () => {
    expect((await call(null, 'PUT', '/alarm-switches', { enabled: false })).status).toBe(404)
    expect((await call(null, 'GET', '/alarm-switches/runner_down')).status).toBe(404)
  })
})
