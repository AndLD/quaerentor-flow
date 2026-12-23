import type { INestApplication } from '@nestjs/common'
import {
  adminQueuesSchema,
  adminRunnersSchema,
  apiErrorSchema,
  PERMISSION,
  roleSchema,
  runnerBotsSchema,
  runsQueue,
  stageQueue
} from '@quaerentor/contracts'
import { STAGE } from '@quaerentor/kernel'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { ownerConfiguration } from '../../../../packages/modules/test/support/owner-configuration.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

describe("the API's queues and runner groups of the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  const queue = new InMemoryJobQueue()
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let QUEUES: SignedInUser
  let RUNNERS: SignedInUser
  const cognito = new CognitoStub()
  const BOT = '00000000-0000-4000-8000-0000000000b1'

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

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_operations')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    QUEUES = await holder('queues@example.com', 'queue keepers', PERMISSION.QueuesManage)
    RUNNERS = await holder('runners@example.com', 'runner keepers', PERMISSION.RunnersManage)
    await database.bot.create({
      data: {
        id: BOT,
        userId: OWNER.id,
        name: 'News',
        state: 'active',
        version: 1,
        runnerGroup: 'default',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    })
    await database.botVersion.create({
      data: { botId: BOT, version: 1, configuration: ownerConfiguration, createdAt: new Date() }
    })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it("lists every failed job of a queue for queues.manage, and tries all of a queue again, or drops them, with the audit's count", async () => {
    const search = stageQueue(STAGE.Search)
    await queue.consume(search, () => Promise.resolve())
    for (const id of ['job-1', 'job-2']) {
      await queue.send({ name: search.name, parse: (value) => value }, { broken: true }, { id })
    }
    await queue.runPending()

    expect(code(await call(RUNNERS, 'GET', '/admin/queues'))).toBe('permission_missing')
    const read = adminQueuesSchema.parse((await call(QUEUES, 'GET', '/admin/queues')).body)
    expect(read.reachable).toBe(true)
    const listed = read.queues.find(({ name }) => name === 'default.search')
    expect(listed?.failed).toBe(2)
    expect(listed?.jobs.map(({ id }) => id).sort()).toEqual(['job-1', 'job-2'])

    expect(code(await call(RUNNERS, 'POST', '/admin/queues/retry-all', { queue: 'default.search' }))).toBe(
      'permission_missing'
    )
    expect((await call(QUEUES, 'POST', '/admin/queues/retry-all', { queue: 'nowhere.search' })).status).toBe(404)
    expect((await call(QUEUES, 'POST', '/admin/queues/retry-all', {})).status).toBe(400)
    expect((await call(QUEUES, 'POST', '/admin/queues/retry-all', { queue: 'default.search' })).body).toEqual({
      count: 2
    })
    await queue.runPending()
    expect((await call(QUEUES, 'POST', '/admin/queues/drop-all', { queue: 'default.search' })).body).toEqual({
      count: 2
    })
    // Nothing left: nothing done, and no line of the log
    expect((await call(QUEUES, 'POST', '/admin/queues/drop-all', { queue: 'default.search' })).body).toEqual({
      count: 0
    })
    const audited = await database.auditEntry.findMany({ where: { targetType: 'job', actorId: QUEUES.id } })
    expect(audited.sort((a, b) => a.action.localeCompare(b.action))).toMatchObject([
      { action: 'queue.drop_all', targetId: null, change: { queue: 'default.search', count: 2 } },
      { action: 'queue.retry_all', targetId: null, change: { queue: 'default.search', count: 2 } }
    ])
  })

  it('shows the runner groups to runners.manage, the owners of the bots only to who may see users, and moves a bot with its schedule', async () => {
    await queue.consume(runsQueue('edge'), () => Promise.resolve())

    expect(code(await call(QUEUES, 'GET', '/admin/runners'))).toBe('permission_missing')
    const before = adminRunnersSchema.parse((await call(RUNNERS, 'GET', '/admin/runners')).body)
    expect(before.groups).toMatchObject([{ group: 'default', up: false, bots: { active: 1, paused: 0 } }])
    const named = runnerBotsSchema.parse((await call(OWNER, 'POST', '/admin/runners/default/bots/search', {})).body)
    expect(named.bots).toMatchObject([{ id: BOT, name: 'News', owner: { email: 'owner@example.com' } }])
    const unnamed = runnerBotsSchema.parse((await call(RUNNERS, 'POST', '/admin/runners/default/bots/search', {})).body)
    expect(unnamed.bots).toMatchObject([{ id: BOT, owner: null }])
    expect((await call(RUNNERS, 'POST', '/admin/runners/Not.A.Group/bots/search', {})).status).toBe(404)

    expect(code(await call(QUEUES, 'PUT', `/admin/runners/bots/${BOT}`, { group: 'edge' }))).toBe('permission_missing')
    expect((await call(RUNNERS, 'PUT', `/admin/runners/bots/${BOT}`, { group: 'Not.A.Group' })).status).toBe(400)
    expect((await call(RUNNERS, 'PUT', '/admin/runners/bots/not-a-uuid', { group: 'edge' })).status).toBe(404)
    expect(
      (await call(RUNNERS, 'PUT', '/admin/runners/bots/00000000-0000-4000-8000-0000000000ff', { group: 'edge' })).status
    ).toBe(404)
    expect((await call(RUNNERS, 'PUT', `/admin/runners/bots/${BOT}`, { group: 'edge' })).body).toEqual({
      group: 'edge',
      before: 'default'
    })
    // The same group again is no change: no second line of the log
    await call(RUNNERS, 'PUT', `/admin/runners/bots/${BOT}`, { group: 'edge' })

    const after = adminRunnersSchema.parse((await call(RUNNERS, 'GET', '/admin/runners')).body)
    expect(after.groups.map(({ group, up, bots }) => ({ group, up, active: bots.active }))).toEqual([
      { group: 'default', up: false, active: 0 },
      { group: 'edge', up: true, active: 1 }
    ])
    expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).runnerGroup).toBe('edge')
    const audited = await database.auditEntry.findMany({ where: { action: 'bot.runner_group' } })
    expect(audited).toMatchObject([
      { actorId: RUNNERS.id, targetType: 'bot', targetId: BOT, change: { group: 'edge', before: 'default' } }
    ])
  })
})
