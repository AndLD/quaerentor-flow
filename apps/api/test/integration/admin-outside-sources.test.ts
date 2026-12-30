import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  OUTSIDE_LIMIT_BOUNDS,
  outsideSourceSchema,
  outsideSourcesSchema,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

describe("the API's outside sources of the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let MANAGER: SignedInUser
  let OTHER: SignedInUser
  const cognito = new CognitoStub()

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

  async function holder(email: string, name: string, permission: string): Promise<SignedInUser> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions: [permission] })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return user
  }

  const limit = { pause: { fromMs: 500, toMs: 1500 }, perMinute: 30, perHour: 600, atOnce: 2, tries: 5 }
  const NOTHING = { pause: null, perMinute: null, perHour: null, atOnce: null }

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_outside_sources')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    MANAGER = await holder('outside@example.com', 'outside keepers', PERMISSION.OutsideManage)
    OTHER = await holder('requests@example.com', 'request viewers', PERMISSION.RequestsView)
  })

  afterEach(async () => {
    await database.outsideSourceLimit.deleteMany()
    await database.auditEntry.deleteMany({ where: { action: { startsWith: 'outside_' } } })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('refuses every route to an admin without outside.manage, and to a visitor who is signed in with no role', async () => {
    for (const [method, path, body] of [
      ['GET', '/admin/outside-sources', undefined],
      ['PUT', '/admin/outside-sources/google-news/limit', { ...NOTHING, tries: 3 }],
      ['DELETE', '/admin/outside-sources/google-news/limit', undefined],
      ['DELETE', '/admin/outside-sources/google-news/pause', undefined]
    ] as const) {
      expect(code(await call(OTHER, method, path, body))).toBe('permission_missing')
    }
    expect(await database.outsideSourceLimit.count()).toBe(0)
  })

  it('lists the sources that have a name, with the default limit of the code, and the fetching servers with the main one first, for outside.manage', async () => {
    const list = outsideSourcesSchema.parse((await call(MANAGER, 'GET', '/admin/outside-sources')).body)

    expect(list.sources.map(({ id }) => id)).toEqual(['google-news', 'bing-news'])
    expect(list.sources[0]).toMatchObject({
      named: true,
      changed: false,
      unlimited: false,
      limit: { pause: { fromMs: 2000, toMs: 3000 }, tries: 3 },
      fetchedBy: ['main']
    })
    expect(list.fetchers).toMatchObject([{ name: 'main', main: true, reads: { kind: 'all' } }])
    expect(list.reachMs).toBe(5000)
    // The super-admin holds it as well
    expect((await call(OWNER, 'GET', '/admin/outside-sources')).status).toBe(200)
  })

  it('sets a limit and the tries, which are in the store at once, and writes the numbers to the audit log under the source', async () => {
    const answer = await call(MANAGER, 'PUT', '/admin/outside-sources/google-news/limit', limit)

    expect(answer.status).toBe(200)
    expect(outsideSourceSchema.parse(answer.body)).toMatchObject({ id: 'google-news', changed: true, limit })
    expect(await database.outsideSourceLimit.findUnique({ where: { source: 'google-news' } })).toMatchObject({
      pauseFromMs: 500,
      pauseToMs: 1500,
      perMinute: 30,
      perHour: 600,
      atOnce: 2,
      tries: 5
    })
    const audited = await database.auditEntry.findMany({ where: { action: 'outside_limit.set' } })
    expect(audited).toMatchObject([
      { actorId: MANAGER.id, targetType: 'outside_source', targetId: 'google-news', change: limit }
    ])
  })

  it('switches a limit off by a limit with every part empty, and lists the source as one that nothing holds back', async () => {
    await call(MANAGER, 'PUT', '/admin/outside-sources/google-news/limit', { ...NOTHING, tries: 3 })

    const [google] = outsideSourcesSchema.parse((await call(MANAGER, 'GET', '/admin/outside-sources')).body).sources
    expect(google).toMatchObject({ unlimited: true, changed: true, limit: { ...NOTHING, tries: 3 } })
  })

  it('lists the host of a source that has a limit, and sets the limit of a host that was never asked', async () => {
    expect(
      (
        await call(MANAGER, 'PUT', '/admin/outside-sources/feeds.example.com/limit', {
          ...NOTHING,
          atOnce: 1,
          tries: 2
        })
      ).status
    ).toBe(200)

    const list = outsideSourcesSchema.parse((await call(MANAGER, 'GET', '/admin/outside-sources')).body)

    expect(list.hosts).toMatchObject([
      { id: 'feeds.example.com', named: false, changed: true, limit: { atOnce: 1, tries: 2 } }
    ])
    expect(list.hostsTotal).toBe(1)
  })

  it.each([
    ['a pause whose start is over its end', { ...limit, pause: { fromMs: 3000, toMs: 2000 } }],
    ['a pause longer than 60 seconds', { ...limit, pause: { fromMs: 0, toMs: 60_001 } }],
    ['a pause with one end only', { ...limit, pause: { fromMs: 1000 } }],
    ['no tries', { ...limit, tries: 0 }],
    ['six tries', { ...limit, tries: OUTSIDE_LIMIT_BOUNDS.maxTries + 1 }],
    ['0 requests in a minute', { ...limit, perMinute: 0 }],
    ['a number of requests that is no whole number', { ...limit, perHour: 1.5 }],
    ['a field that is not one of the limit', { ...limit, burst: 5 }],
    ['a body with no tries', { pause: null, perMinute: null, perHour: null, atOnce: null }]
  ])('refuses %s, and changes and records nothing', async (_case, body) => {
    const answer = await call(MANAGER, 'PUT', '/admin/outside-sources/google-news/limit', body)

    expect(answer.status).toBe(400)
    expect(await database.outsideSourceLimit.count()).toBe(0)
    expect(await database.auditEntry.count({ where: { action: 'outside_limit.set' } })).toBe(0)
  })

  it('takes a pause of exactly 60 seconds and a fixed pause', async () => {
    const answer = await call(MANAGER, 'PUT', '/admin/outside-sources/google-news/limit', {
      ...limit,
      pause: { fromMs: 60_000, toMs: 60_000 }
    })

    expect(answer.status).toBe(200)
  })

  it.each([
    ['an address', encodeURIComponent('https://feeds.example.com/rss?token=abc')],
    ['an address with a user', encodeURIComponent('user@feeds.example.com')],
    ['a name with a path', encodeURIComponent('feeds.example.com/rss')],
    ['a name with a port', encodeURIComponent('feeds.example.com:8080')]
  ])('answers 404 for %s as a source, whatever the route, and never stores it', async (_case, source) => {
    expect((await call(MANAGER, 'PUT', `/admin/outside-sources/${source}/limit`, limit)).status).toBe(404)
    expect((await call(MANAGER, 'DELETE', `/admin/outside-sources/${source}/limit`)).status).toBe(404)
    expect((await call(MANAGER, 'DELETE', `/admin/outside-sources/${source}/pause`)).status).toBe(404)
    expect(await database.outsideSourceLimit.count()).toBe(0)
  })

  it('puts the default back, which is in the audit log, and answers 404 when an admin had set none', async () => {
    await call(MANAGER, 'PUT', '/admin/outside-sources/google-news/limit', limit)

    const back = await call(MANAGER, 'DELETE', '/admin/outside-sources/google-news/limit')

    expect(outsideSourceSchema.parse(back.body)).toMatchObject({
      changed: false,
      limit: { pause: { fromMs: 2000, toMs: 3000 }, tries: 3 }
    })
    expect(await database.outsideSourceLimit.count()).toBe(0)
    expect((await call(MANAGER, 'DELETE', '/admin/outside-sources/google-news/limit')).status).toBe(404)
    expect(
      await database.auditEntry.count({ where: { action: 'outside_limit.reset', targetId: 'google-news' } })
    ).toBeGreaterThan(0)
  })

  it('answers 404 to the end of a pause that no refusal set', async () => {
    expect((await call(MANAGER, 'DELETE', '/admin/outside-sources/google-news/pause')).status).toBe(404)
  })
})
