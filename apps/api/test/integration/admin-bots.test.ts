import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminBotDetailSchema,
  adminBotListSchema,
  adminBotSchema,
  apiErrorSchema,
  PERMISSION,
  roleSchema,
  runsQueue,
  runDetailSchema,
  runListSchema,
  runSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as { topics: { id: string; fixedItems?: unknown[] }[]; include: { topicId: string }[] } & Record<string, unknown>
const ids = ['armed-forces', 'mobilisation']
const freeConfiguration = {
  ...owner,
  topics: owner.topics.filter((topic) => ids.includes(topic.id)).map((topic) => ({ ...topic, fixedItems: [] })),
  include: owner.include.filter((words) => ids.includes(words.topicId)),
  retention: { enabled: true, days: 14 }
}
const NONE = '00000000-0000-4000-8000-00000000ffff'

describe("the API's bots and runs of the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  const queue = new InMemoryJobQueue()
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  let botId: string
  const cognito = new CognitoStub()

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

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_bots')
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
      (
        await call(OWNER, 'POST', '/admin/roles', {
          name: 'watchers',
          permissions: [PERMISSION.BotsView, PERMISSION.RunsView]
        })
      ).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    botId = (
      (await call(ANN, 'POST', '/bots', { name: 'News', configuration: freeConfiguration })).body as { id: string }
    ).id
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it("lists every user's bots with their owners, finds them by a name or an email, and opens one read-only", async () => {
    const all = adminBotListSchema.parse((await call(VIEWER, 'POST', '/admin/bots/search', {})).body)
    expect(all.bots).toMatchObject([{ id: botId, name: 'News', state: 'active', owner: { id: ANN.id } }])
    expect(all.next).toBeNull()

    for (const search of ['NEWS', 'ann@exa', ANN.id, botId]) {
      expect(
        adminBotListSchema.parse((await call(VIEWER, 'POST', '/admin/bots/search', { search })).body).bots
      ).toHaveLength(1)
    }
    expect(
      adminBotListSchema.parse((await call(VIEWER, 'POST', '/admin/bots/search', { search: 'nobody%' })).body).bots
    ).toEqual([])

    const detail = adminBotDetailSchema.parse((await call(VIEWER, 'GET', `/admin/bots/${botId}`)).body)
    expect(detail.configuration.topics.length).toBeGreaterThan(0)
    expect((await call(VIEWER, 'GET', `/admin/bots/${NONE}`)).status).toBe(404)
    expect((await call(VIEWER, 'GET', '/admin/bots/not-an-id')).status).toBe(404)
  })

  it('lets a permission through to its own routes only', async () => {
    expect(code(await call(VIEWER, 'PUT', `/admin/bots/${botId}/pause`))).toBe('permission_missing')
    expect(code(await call(VIEWER, 'POST', `/admin/bots/${botId}/runs`))).toBe('permission_missing')
    expect((await call(ANN, 'POST', '/admin/bots/search', {})).status).toBe(403)
    expect((await call(null, 'POST', '/admin/bots/search', {})).status).toBe(401)
  })

  it('pauses and resumes a bot of a user as the user does, and the schedule follows', async () => {
    expect(await queue.scheduleIds(runsQueue())).not.toEqual([])

    const paused = adminBotSchema.parse((await call(OWNER, 'PUT', `/admin/bots/${botId}/pause`)).body)
    expect(paused).toMatchObject({ state: 'paused', pauseReason: 'user' })
    expect(await queue.scheduleIds(runsQueue())).toEqual([])
    expect(code(await call(OWNER, 'POST', `/admin/bots/${botId}/runs`))).toBe('bot_paused')

    const resumed = adminBotSchema.parse((await call(OWNER, 'PUT', `/admin/bots/${botId}/resume`)).body)
    expect(resumed.state).toBe('active')
    expect(resumed.pauseReason).toBeUndefined()
    expect(await queue.scheduleIds(runsQueue())).not.toEqual([])
    expect((await call(OWNER, 'PUT', `/admin/bots/${NONE}/pause`)).status).toBe(404)
  })

  it("runs a bot now in its owner's name, once at a time, and shows the run with its stages and its breakdown", async () => {
    const started = runSchema.parse((await call(OWNER, 'POST', `/admin/bots/${botId}/runs`)).body)
    expect(started).toMatchObject({ botId, trigger: 'manual', state: 'queued' })
    expect(code(await call(OWNER, 'POST', `/admin/bots/${botId}/runs`))).toBe('run_in_progress')

    const listed = runListSchema.parse((await call(VIEWER, 'GET', `/admin/bots/${botId}/runs`)).body)
    // The refused second run is recorded as skipped, and is the newest
    expect(listed.runs.map(({ state }) => state)).toEqual(['skipped', 'queued'])
    expect(listed.runs.find(({ id }) => id === started.id)).toMatchObject({ stages: { search: { state: 'waiting' } } })
    const detail = runDetailSchema.parse((await call(VIEWER, 'GET', `/admin/bots/${botId}/runs/${started.id}`)).body)
    expect(detail.run.id).toBe(started.id)
    expect((await call(VIEWER, 'GET', `/admin/bots/${botId}/runs/${NONE}`)).status).toBe(404)
    expect((await call(VIEWER, 'GET', `/admin/bots/${NONE}/runs`)).status).toBe(404)
    expect((await call(OWNER, 'POST', `/admin/bots/${NONE}/runs`)).status).toBe(404)
    expect(await database.run.count({ where: { botId } })).toBe(2)
  })
})
