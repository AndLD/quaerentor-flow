import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  checkedFetchingServerSchema,
  addedFetchingServerSchema,
  fetchingServersSchema,
  outsideSourcesSchema,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { FakeCipher } from '../../../../packages/modules/test/support/fake-cipher.js'
import { testServices } from '../support/services.js'
import { signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

describe("the API's fetching servers of the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let OUTSIDE: SignedInUser
  let FETCHERS: SignedInUser
  let OTHER: SignedInUser
  const cognito = new CognitoStub()
  const cipher = new FakeCipher()

  async function call(
    user: SignedInUser,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; headers: Headers }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: user.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json(), headers: response.headers }
  }

  const refused = (answer: { body: unknown }): { code: string; message: string } => apiErrorSchema.parse(answer.body)

  async function holder(email: string, name: string, permission: string): Promise<SignedInUser> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions: [permission] })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return user
  }

  const added = async (user = FETCHERS, name = 'second'): Promise<{ secret: string; version: number }> => {
    const answer = await call(user, 'POST', '/admin/fetching-servers', {
      name,
      address: `http://${name}:3003`,
      publicAddress: '203.0.113.9'
    })
    expect(answer.status).toBe(201)
    const parsed = addedFetchingServerSchema.parse(answer.body)
    return { secret: parsed.secret, version: parsed.servers.version }
  }

  /** What a check that passed does, which a runner makes in production: the API has none here. */
  const checked = (name = 'second'): Promise<unknown> =>
    database.outsideFetcher.update({ where: { name }, data: { checkedAt: new Date() } })

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_fetching_servers')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({ database, identity: stubIdentity(cognito), encrypter: cipher })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    FETCHERS = await holder('fetchers@example.com', 'fetching keepers', PERMISSION.FetchersManage)
    OUTSIDE = await holder('outside@example.com', 'outside keepers', PERMISSION.OutsideManage)
    OTHER = await holder('requests@example.com', 'request viewers', PERMISSION.RequestsView)
  })

  afterEach(async () => {
    await database.outsideFetcher.deleteMany()
    await database.outsideFetchingRules.deleteMany()
    await database.auditEntry.deleteMany({ where: { action: { startsWith: 'fetcher.' } } })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  const ROUTES = [
    ['GET', '/admin/fetching-servers', undefined],
    ['POST', '/admin/fetching-servers', { name: 'second', address: 'http://second:3003', publicAddress: 'x' }],
    ['PUT', '/admin/fetching-servers/rules', { readAtVersion: 0, rules: {} }],
    ['POST', '/admin/fetching-servers/second/check', {}],
    ['POST', '/admin/fetching-servers/second/pause', { paused: true }],
    ['POST', '/admin/fetching-servers/second/secret', undefined],
    ['POST', '/admin/fetching-servers/second/remove', {}]
  ] as const

  it('refuses every route to an admin without fetchers.manage, the holder of outside.manage included, and writes nothing', async () => {
    for (const user of [OUTSIDE, OTHER]) {
      for (const [method, path, body] of ROUTES) {
        expect(refused(await call(user, method, path, body)).code).toBe('permission_missing')
      }
    }
    expect(await database.outsideFetcher.count()).toBe(0)
    expect(await database.auditEntry.count({ where: { action: { startsWith: 'fetcher.' } } })).toBe(0)
  })

  it('gives the permission to the super-admin role and to no other role that exists, and the list is that of an admin who holds it', async () => {
    const holders = (await database.role.findMany()).filter(({ permissions }) =>
      permissions.includes('fetchers.manage')
    )
    // The roles of the test are the ones that hold it besides: the migration gave it to the super-admin's alone
    expect(holders.map(({ id }) => id)).toContain('00000000-0000-4000-8000-000000000001')
    expect(holders.map(({ name }) => name).sort()).toEqual(['fetching keepers', 'super-admin'])
    const superAdmin = await database.role.findUniqueOrThrow({ where: { id: '00000000-0000-4000-8000-000000000001' } })
    expect(superAdmin.permissions).toContain('fetchers.manage')
    // The owner, the super-admin, reads it as well
    expect((await call(OWNER, 'GET', '/admin/fetching-servers')).status).toBe(200)
  })

  it('lists the main server alone, for the permission, and keeps every answer from the caches', async () => {
    const answer = await call(FETCHERS, 'GET', '/admin/fetching-servers')

    expect(answer.status).toBe(200)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(fetchingServersSchema.parse(answer.body)).toMatchObject({
      version: 0,
      sources: ['google-news', 'bing-news', 'feeds'],
      servers: [{ name: 'main', main: true, reads: { kind: 'all' } }]
    })
  })

  it('adds a server, shows its secret once, seals it, and writes to the audit log what was asked and never the secret nor the address', async () => {
    const { secret } = await added()

    const row = await database.outsideFetcher.findUniqueOrThrow({ where: { name: 'second' } })
    expect(row.sealedSecret).not.toContain(secret)
    expect(row.checkedAt).toBeNull()
    expect(JSON.stringify((await call(FETCHERS, 'GET', '/admin/fetching-servers')).body)).not.toContain(secret)
    const entries = await database.auditEntry.findMany({ where: { action: 'fetcher.add' } })
    expect(entries).toMatchObject([
      {
        actorId: FETCHERS.id,
        targetType: 'fetching_server',
        targetId: 'second',
        change: { name: 'second', publicAddress: '203.0.113.9' }
      }
    ])
    expect(JSON.stringify(entries)).not.toContain(secret)
    expect(JSON.stringify(entries)).not.toContain('second:3003')
    // The page of the outside sources, for the other permission, lists it with its public address and never the address it is asked on
    const outside = outsideSourcesSchema.parse((await call(OUTSIDE, 'GET', '/admin/outside-sources')).body)
    expect(JSON.stringify(outside)).not.toContain('second:3003')
    expect(outside.fetchers.map(({ name }) => name)).toEqual(['main', 'second'])
  })

  it('refuses an address that is the main server`s or the machine`s, a name that is taken, and what is not a name, each with its reason', async () => {
    const add = async (body: Record<string, unknown>): Promise<{ status: number; code: string; message: string }> => {
      const answer = await call(FETCHERS, 'POST', '/admin/fetching-servers', body)
      return { status: answer.status, ...refused(answer) }
    }
    const base = { name: 'second', address: 'http://second:3003', publicAddress: 'x' }

    expect(await add({ ...base, address: 'http://api:3001' })).toMatchObject({
      status: 422,
      code: 'fetcher_refused',
      message: 'address-main'
    })
    expect(await add({ ...base, address: 'http://localhost:3003' })).toMatchObject({ message: 'address-machine' })
    expect(await add({ ...base, address: 'https://127.0.0.1' })).toMatchObject({ message: 'address-machine' })
    expect(await add({ ...base, name: 'main' })).toMatchObject({ message: 'name-invalid' })
    expect((await call(FETCHERS, 'POST', '/admin/fetching-servers', { ...base, extra: 1 })).status).toBe(400)
    await added()
    expect(await add(base)).toMatchObject({ message: 'name-taken' })
    expect(await database.outsideFetcher.count()).toBe(1)
  })

  it('checks a server by a runner, and says that no runner took it where there is none', async () => {
    await added()

    const answer = await call(FETCHERS, 'POST', '/admin/fetching-servers/second/check', {})

    expect(answer.status).toBe(201)
    expect(checkedFetchingServerSchema.parse(answer.body)).toMatchObject({ outcome: 'no-runner', pinned: false })
    expect((await call(FETCHERS, 'POST', '/admin/fetching-servers/ghost/check', {})).status).toBe(404)
    expect((await call(FETCHERS, 'POST', '/admin/fetching-servers/Not A Name/check', {})).status).toBe(404)
    expect(await database.auditEntry.count({ where: { action: 'fetcher.check' } })).toBe(1)
  })

  it('saves what the servers read at once, and refuses a server that is not checked, a stale version and a source with no server', async () => {
    const { version } = await added()
    const save = async (
      readAtVersion: number,
      rules: Record<string, unknown>
    ): Promise<{ status: number; body: unknown }> =>
      call(FETCHERS, 'PUT', '/admin/fetching-servers/rules', { readAtVersion, rules })

    const unchecked = await save(version, { second: { kind: 'only', sources: ['feeds'] } })
    expect(unchecked.status).toBe(422)
    expect(refused(unchecked).message).toBe('not-checked')

    await checked()
    const unread = await save(version, {
      main: { kind: 'only', sources: [] },
      second: { kind: 'only', sources: ['feeds'] }
    })
    expect(unread.status).toBe(409)
    expect(refused(unread).code).toBe('fetching_unread')
    expect(refused(unread).message).toContain('google-news')

    const saved = await save(version, {
      main: { kind: 'except', sources: ['feeds'] },
      second: { kind: 'only', sources: ['feeds'] }
    })
    expect(saved.status).toBe(200)
    expect(fetchingServersSchema.parse(saved.body).servers.map(({ name, reads }) => [name, reads])).toEqual([
      ['main', { kind: 'except', sources: ['feeds'] }],
      ['second', { kind: 'only', sources: ['feeds'] }]
    ])

    const stale = await save(version, { main: { kind: 'all' } })
    expect(stale.status).toBe(409)
    expect(refused(stale).code).toBe('fetching_changed')
    expect((await database.outsideFetchingRules.findUniqueOrThrow({ where: { id: 1 } })).rules).toEqual({
      main: { kind: 'except', sources: ['feeds'] },
      second: { kind: 'only', sources: ['feeds'] }
    })
    expect(
      (
        await call(FETCHERS, 'PUT', '/admin/fetching-servers/rules', {
          readAtVersion: 0,
          rules: { second: { kind: 'maybe' } }
        })
      ).status
    ).toBe(400)
    expect(await database.auditEntry.count({ where: { action: 'fetcher.reads' } })).toBe(1)
  })

  it('pauses a server, asking first when no other server would read its sources, never pauses or takes away the main one, and takes one away', async () => {
    const { version } = await added()
    await checked()
    await call(FETCHERS, 'PUT', '/admin/fetching-servers/rules', {
      readAtVersion: version,
      rules: { main: { kind: 'except', sources: ['feeds'] }, second: { kind: 'only', sources: ['feeds'] } }
    })

    const asked = await call(FETCHERS, 'POST', '/admin/fetching-servers/second/pause', { paused: true })
    expect(asked.status).toBe(409)
    expect(refused(asked).code).toBe('fetching_unread')
    expect(refused(asked).message).toContain('feeds')
    const paused = await call(FETCHERS, 'POST', '/admin/fetching-servers/second/pause', {
      paused: true,
      confirmed: true
    })
    expect(paused.status).toBe(201)
    expect(fetchingServersSchema.parse(paused.body).servers[1]).toMatchObject({ paused: true })

    expect(refused(await call(FETCHERS, 'POST', '/admin/fetching-servers/main/pause', { paused: true })).message).toBe(
      'main-fixed'
    )
    expect(refused(await call(FETCHERS, 'POST', '/admin/fetching-servers/main/remove', {})).message).toBe('main-fixed')
    expect(refused(await call(FETCHERS, 'POST', '/admin/fetching-servers/second/remove', {})).code).toBe(
      'fetching_unread'
    )
    await call(FETCHERS, 'PUT', '/admin/fetching-servers/rules', {
      readAtVersion: (await database.outsideFetchingRules.findUniqueOrThrow({ where: { id: 1 } })).version,
      rules: { main: { kind: 'all' } }
    })
    expect((await call(FETCHERS, 'POST', '/admin/fetching-servers/second/remove', {})).status).toBe(201)
    expect(await database.outsideFetcher.count()).toBe(0)
    for (const action of ['fetcher.pause', 'fetcher.remove', 'fetcher.reads']) {
      expect(await database.auditEntry.count({ where: { action } })).toBeGreaterThan(0)
    }
  })

  it('gives a new secret that is shown once, and writes nothing of it to the audit log', async () => {
    const { secret } = await added()

    const answer = await call(FETCHERS, 'POST', '/admin/fetching-servers/second/secret')

    expect(answer.status).toBe(201)
    const renewed = addedFetchingServerSchema.parse(answer.body)
    expect(renewed.secret).not.toBe(secret)
    const entries = await database.auditEntry.findMany({ where: { action: 'fetcher.secret' } })
    expect(entries).toHaveLength(1)
    expect(JSON.stringify(entries)).not.toContain(renewed.secret)
    expect(JSON.stringify(entries)).not.toContain(secret)
  })
})
