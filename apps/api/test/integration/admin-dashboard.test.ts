import type { INestApplication } from '@nestjs/common'
import {
  adminDashboardSchema,
  apiErrorSchema,
  PERMISSION,
  roleSchema,
  serviceResourcesSchema,
  stageQueue
} from '@quaerentor/contracts'
import { STAGE } from '@quaerentor/kernel'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

describe("the API's dashboard of the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  const queue = new InMemoryJobQueue()
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  const cognito = new CognitoStub()
  const job = { queue: 'default.search', id: 'job-1' }

  async function call(
    user: SignedInUser,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: user.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_dashboard')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'watchers', permissions: [PERMISSION.DashboardView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('shows a viewer the services, the queues and the dead letters, and lets only queues.manage act on one', async () => {
    const search = stageQueue(STAGE.Search)
    await queue.consume(search, () => Promise.resolve())
    await queue.send({ name: search.name, parse: (value) => value }, { broken: true }, { id: job.id })
    await queue.runPending()

    const read = adminDashboardSchema.parse((await call(VIEWER, 'GET', '/admin/dashboard')).body)
    expect(read.services.map(({ service, up }) => [service, up])).toEqual([
      ['api', true],
      ['database', true],
      ['queue', true],
      ['runner', false]
    ])
    expect(read.deadLetters).toMatchObject([job])
    expect(read.usage.find(({ resource }) => resource === 'databaseStorage')?.used).toBeGreaterThan(0)

    expect(code(await call(VIEWER, 'POST', '/admin/queues/retry-job', job))).toBe('permission_missing')
    expect(code(await call(VIEWER, 'POST', '/admin/queues/drop-job', job))).toBe('permission_missing')
    expect(await call(OWNER, 'POST', '/admin/queues/drop-job', { queue: 'default.search' })).toMatchObject({
      status: 400
    })
    expect((await call(OWNER, 'POST', '/admin/queues/retry-job', job)).body).toEqual({ done: true })
    await queue.runPending()
    expect((await call(OWNER, 'POST', '/admin/queues/drop-job', job)).body).toEqual({ done: true })
    expect((await call(OWNER, 'POST', '/admin/queues/drop-job', job)).status).toBe(404)
    const audited = await database.auditEntry.findMany({ where: { targetId: job.id } })
    const entry = { actorId: OWNER.id, targetType: 'job', targetId: job.id, change: { queue: job.queue } }
    expect(audited.sort((a, b) => a.action.localeCompare(b.action))).toMatchObject([
      { ...entry, action: 'queue.drop_job' },
      { ...entry, action: 'queue.retry_job' }
    ])
  })

  it('shows the service’s resources to dashboard.view, and lets only defaults.manage act on them, keeping the audit', async () => {
    const id = '00000000-0000-4000-8000-0000000000e1'
    await database.serviceKey.create({
      data: {
        id,
        provider: 'tavily',
        label: 'one',
        record: 'envelope',
        hint: 'abcd',
        fingerprint: 'f',
        keyId: 'k',
        cap: 5,
        createdAt: new Date()
      }
    })
    const read = serviceResourcesSchema.parse((await call(VIEWER, 'GET', '/admin/service')).body)
    expect(read.keys).toMatchObject([{ id, cap: 5, outFor: null }])
    expect(JSON.stringify(read)).not.toContain('envelope')

    for (const [method, path, body] of [
      ['POST', `/admin/service/keys/${id}/withdraw`],
      ['POST', `/admin/service/keys/${id}/restore`],
      ['PUT', '/admin/service/test-limits', read.limits]
    ] as const) {
      expect(code(await call(VIEWER, method, path, body))).toBe('permission_missing')
    }
    expect((await call(OWNER, 'POST', `/admin/service/keys/${id}/withdraw`)).body).toEqual({ done: true })
    expect((await call(OWNER, 'POST', `/admin/service/keys/${id}/restore`)).body).toEqual({ done: true })
    expect((await call(OWNER, 'POST', '/admin/service/keys/00000000-0000-4000-8000-0000000000e2/restore')).status).toBe(
      404
    )
    expect((await call(OWNER, 'PUT', '/admin/service/test-limits', { perUser: 1 })).status).toBe(400)
    expect((await call(OWNER, 'PUT', '/admin/service/test-limits', { ...read.limits, perUser: 2 })).status).toBe(200)
    expect(
      (await database.auditEntry.findMany({ where: { targetType: { in: ['service_key', 'test_mode'] } } }))
        .map(({ action }) => action)
        .sort()
    ).toEqual(['service_key.restore', 'service_key.withdraw', 'test_mode.limits'])
  })
})
