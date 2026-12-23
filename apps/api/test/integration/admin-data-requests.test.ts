import type { INestApplication } from '@nestjs/common'
import {
  auditListSchema,
  blockedDomainsSchema,
  dataRequestHostsSchema,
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

describe("the API's data requests in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let OWNER: SignedInUser
  let WATCHER: SignedInUser
  let BLOCKER: SignedInUser
  let OTHER: SignedInUser
  let ANN: SignedInUser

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
    return { status: response.status, body: await response.json() }
  }

  async function grant(email: string, name: string, permissions: string[]): Promise<SignedInUser> {
    const admin = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${admin.id}/roles/${role.id}`)).status).toBe(200)
    return admin
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_data_requests')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    WATCHER = await grant('watcher@example.com', 'request watchers', [PERMISSION.RequestsView])
    BLOCKER = await grant('blocker@example.com', 'domain blockers', [PERMISSION.RequestsBlock])
    OTHER = await grant('other@example.com', 'user viewers', [PERMISSION.UsersView])
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('lists the domains called to requests.view, the ones with the most problems first, and to no one else', async () => {
    const day = new Date()
    day.setUTCHours(0, 0, 0, 0)
    const at = new Date()
    await database.dataRequestDay.createMany({
      data: [
        { host: 'quiet.example', day, calls: 9, failures: 0, refusals: 0 },
        {
          host: 'down.example',
          day,
          calls: 3,
          failures: 2,
          refusals: 0,
          lastProblemAt: at,
          lastKind: 'failed',
          lastReason: 'status',
          lastStatus: 502
        },
        {
          host: 'old.example',
          day: new Date(day.getTime() - 40 * 24 * 60 * 60 * 1000),
          calls: 5,
          failures: 5,
          refusals: 0
        }
      ]
    })
    const list = dataRequestHostsSchema.parse((await call(WATCHER, 'GET', '/admin/data-requests')).body)
    expect(list).toMatchObject({ days: 30, total: 2 })
    expect(list.hosts.map(({ host }) => host)).toEqual(['down.example', 'quiet.example'])
    expect(list.hosts[0]).toMatchObject({
      calls: 3,
      failures: 2,
      blocked: false,
      lastProblem: { kind: 'failed', reason: 'status', status: 502 }
    })
    for (const user of [BLOCKER, OTHER, ANN]) {
      expect((await call(user, 'GET', '/admin/data-requests')).status).toBe(403)
    }
    expect((await call(null, 'GET', '/admin/data-requests')).status).toBe(401)
  })

  it('keeps the block list for requests.block: a domain read from a name or an address, once, and taken off again', async () => {
    expect(
      blockedDomainsSchema.parse((await call(WATCHER, 'GET', '/admin/data-requests/blocked')).body).domains
    ).toEqual([])
    expect((await call(BLOCKER, 'GET', '/admin/data-requests/blocked')).status).toBe(200)
    expect((await call(OTHER, 'GET', '/admin/data-requests/blocked')).status).toBe(403)

    const added = await call(BLOCKER, 'POST', '/admin/data-requests/blocked', { domain: ' https://Down.Example/path ' })
    expect(added.status).toBe(201)
    expect(blockedDomainsSchema.parse(added.body).domains.map(({ domain }) => domain)).toEqual(['down.example'])
    expect((await call(BLOCKER, 'POST', '/admin/data-requests/blocked', { domain: 'down.example' })).status).toBe(201)
    expect(
      blockedDomainsSchema.parse((await call(WATCHER, 'GET', '/admin/data-requests/blocked')).body).domains
    ).toHaveLength(1)
    expect(
      dataRequestHostsSchema.parse((await call(WATCHER, 'GET', '/admin/data-requests')).body).hosts[0]
    ).toMatchObject({
      host: 'down.example',
      blocked: true
    })

    for (const bad of [{ domain: 'not a domain' }, { domain: '' }, {}, { domain: 'a.example', extra: 1 }]) {
      expect((await call(BLOCKER, 'POST', '/admin/data-requests/blocked', bad)).status).toBe(400)
    }
    expect((await call(WATCHER, 'POST', '/admin/data-requests/blocked', { domain: 'b.example' })).status).toBe(403)
    expect((await call(WATCHER, 'DELETE', '/admin/data-requests/blocked/down.example')).status).toBe(403)

    expect((await call(BLOCKER, 'DELETE', '/admin/data-requests/blocked/down.example')).status).toBe(200)
    expect((await call(BLOCKER, 'DELETE', '/admin/data-requests/blocked/down.example')).status).toBe(404)
    expect(await database.blockedDomain.count()).toBe(0)
  })

  it('writes each block and unblock to the audit log with the domain', async () => {
    const log = auditListSchema.parse((await call(OWNER, 'POST', '/admin/audit/search', {})).body)
    const entries = log.entries.filter(({ target }) => target.type === 'domain')
    expect(entries.map(({ action, target }) => [action, target.id])).toEqual(
      expect.arrayContaining([
        ['domain.block', 'down.example'],
        ['domain.unblock', 'down.example']
      ])
    )
    expect(entries.filter(({ action }) => action === 'domain.block')).toHaveLength(2)
  })
})
