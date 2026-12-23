import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminBotDetailSchema,
  adminBotListSchema,
  adminBotSchema,
  adminPostListSchema,
  adminPostStatisticsSchema,
  apiErrorSchema,
  PERMISSION,
  roleSchema,
  clearRunAnswerSchema,
  PUBLISHING_ACTION,
  runsQueue,
  stageQueue,
  runDetailSchema,
  runListSchema,
  runSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { STAGE } from '@quaerentor/kernel'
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
    expect(runSchema.parse((await call(OWNER, 'POST', `/admin/bots/${botId}/runs`)).body).trigger).toBe('manual')
    expect(adminBotSchema.parse((await call(OWNER, 'PUT', `/admin/bots/${botId}/pause`)).body).state).toBe('paused')
    await database.run.deleteMany()

    const resumed = adminBotSchema.parse((await call(OWNER, 'PUT', `/admin/bots/${botId}/resume`)).body)
    expect(resumed.state).toBe('active')
    expect(resumed.pauseReason).toBeUndefined()
    expect(await queue.scheduleIds(runsQueue())).not.toEqual([])
    expect((await call(OWNER, 'PUT', `/admin/bots/${NONE}/pause`)).status).toBe(404)
  })

  it("runs a bot now in its owner's name, once at a time, and shows the run with its stages and its breakdown", async () => {
    const started = runSchema.parse((await call(OWNER, 'POST', `/admin/bots/${botId}/runs`)).body)
    // The lists say that an admin asked, so that the user can tell it from a press of their own
    expect(started).toMatchObject({ botId, trigger: 'manual', byAdmin: true, state: 'queued' })
    expect(code(await call(OWNER, 'POST', `/admin/bots/${botId}/runs`))).toBe('run_in_progress')

    const listed = runListSchema.parse((await call(VIEWER, 'GET', `/admin/bots/${botId}/runs`)).body)
    // The refused second run is recorded as skipped, and is the newest
    expect(listed.runs.map(({ state }) => state)).toEqual(['skipped', 'queued'])
    expect(listed.runs.map(({ byAdmin }) => byAdmin)).toEqual([true, true])
    expect(listed.runs.find(({ id }) => id === started.id)).toMatchObject({ stages: { search: { state: 'waiting' } } })
    const detail = runDetailSchema.parse((await call(VIEWER, 'GET', `/admin/bots/${botId}/runs/${started.id}`)).body)
    expect(detail.run.id).toBe(started.id)
    expect((await call(VIEWER, 'GET', `/admin/bots/${botId}/runs/${NONE}`)).status).toBe(404)
    expect((await call(VIEWER, 'GET', `/admin/bots/${NONE}/runs`)).status).toBe(404)
    expect((await call(OWNER, 'POST', `/admin/bots/${NONE}/runs`)).status).toBe(404)
    expect(await database.run.count({ where: { botId } })).toBe(2)
  })

  it("refuses an admin's run now while a preview of the bot is writing, naming the preview", async () => {
    await call(OWNER, 'POST', `/admin/bots/${botId}/runs`)
    await database.run.updateMany({ where: { botId }, data: { trigger: 'preview' } })

    expect(code(await call(OWNER, 'POST', `/admin/bots/${botId}/runs`))).toBe('preview_in_progress')
  })

  it('shows what clearing a run takes, and begins it only when the same admin confirms, not while a run works', async () => {
    const running = (await database.run.findFirstOrThrow({ where: { botId, state: 'queued' } })).id
    const path = `/admin/bots/${botId}/runs/${running}/clear`
    expect(code(await call(OWNER, 'POST', path, {}))).toBe('run_in_progress')
    await database.run.updateMany({ where: { botId }, data: { state: 'published' } })
    await database.runCandidate.create({
      data: {
        runId: running,
        position: 0,
        topicId: 'economy',
        query: 'q',
        title: 't',
        link: 'https://a.example/1',
        source: 'a.example',
        summary: '',
        publishedAt: new Date(),
        foundBy: [],
        fate: 'taken'
      }
    })
    const jobs: unknown[] = []
    await queue.consume(stageQueue(STAGE.Publishing), (job) => {
      jobs.push(job.payload)
      return Promise.resolve()
    })

    const shown = clearRunAnswerSchema.parse((await call(OWNER, 'POST', path, {})).body)
    expect(shown).toMatchObject({
      outcome: 'shown',
      shown: {
        runId: running,
        state: 'published',
        candidates: 1,
        items: 0,
        posts: [],
        outlets: { goes: [], stays: [] }
      }
    })
    // Another admin's confirmation is no confirmation, and the viewer has no permission to clear
    expect(code(await call(VIEWER, 'POST', path, { confirm: true }))).toBe('permission_missing')
    expect(await call(OWNER, 'POST', path, { confirm: 'yes' })).toMatchObject({ status: 400 })
    await queue.runPending()
    expect(jobs).toEqual([])

    const confirmed = clearRunAnswerSchema.parse((await call(OWNER, 'POST', path, { confirm: true })).body)
    expect(confirmed).toEqual({ outcome: 'queued', runId: running })
    await queue.runPending()
    expect(jobs).toEqual([{ runId: running, action: PUBLISHING_ACTION.Clear, askedBy: OWNER.id }])
    expect((await call(OWNER, 'POST', `/admin/bots/${botId}/runs/${NONE}/clear`, {})).status).toBe(404)
    expect((await call(OWNER, 'POST', `/admin/bots/${NONE}/runs/${running}/clear`, {})).status).toBe(404)
  })

  it('lists every post with its channels and counts, and takes one down or sends it again by its own permission', async () => {
    const run = await database.run.findFirstOrThrow({ where: { botId, state: 'published' } })
    const now = new Date()
    await database.delivery.create({
      data: {
        runId: run.id,
        destinationId: 'main',
        botId,
        chat: '@news',
        messages: [],
        state: 'delivered',
        deliveredAt: now,
        createdAt: now,
        updatedAt: now
      }
    })
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'readers', permissions: [PERMISSION.PostsView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)

    const list = adminPostListSchema.parse((await call(VIEWER, 'POST', '/admin/posts/search', { search: 'ann@' })).body)
    expect(list.posts).toMatchObject([
      { runId: run.id, botId, botName: 'News', destinations: [{ chat: '@news', state: 'delivered' }] }
    ])
    const statistics = adminPostStatisticsSchema.parse((await call(VIEWER, 'GET', '/admin/posts/statistics')).body)
    expect(statistics.periods.today.published).toBe(1)
    expect(statistics.channels).toMatchObject([{ chat: '@news', today: { published: 1, deleted: 0 } }])
    const takeDown = `/admin/bots/${botId}/runs/${run.id}/take-down`
    expect(code(await call(VIEWER, 'POST', takeDown))).toBe('permission_missing')
    expect(code(await call(VIEWER, 'POST', `/admin/bots/${botId}/runs/${run.id}/resend`))).toBe('permission_missing')
    expect((await call(ANN, 'POST', '/admin/posts/search', {})).status).toBe(403)
    expect((await call(null, 'GET', '/admin/posts/statistics')).status).toBe(401)

    const jobs: unknown[] = []
    await queue.consume(stageQueue(STAGE.Publishing), (job) => {
      jobs.push(job.payload)
      return Promise.resolve()
    })
    expect((await call(OWNER, 'POST', takeDown)).body).toEqual({ queued: true })
    expect((await call(OWNER, 'POST', `/admin/bots/${botId}/runs/${run.id}/resend`)).body).toEqual({ queued: true })
    await queue.runPending()
    expect(jobs).toEqual(
      expect.arrayContaining([
        { runId: run.id, action: PUBLISHING_ACTION.TakeDown, askedBy: OWNER.id },
        { runId: run.id, action: PUBLISHING_ACTION.Resend, askedBy: OWNER.id }
      ])
    )
    expect((await call(OWNER, 'POST', `/admin/bots/${botId}/runs/${NONE}/take-down`)).status).toBe(404)
    const audited = await database.auditEntry.findMany({ where: { targetId: run.id, action: { startsWith: 'post.' } } })
    const entry = { actorId: OWNER.id, targetType: 'run', targetId: run.id, change: { botId } }
    expect(audited.sort((a, b) => a.action.localeCompare(b.action))).toMatchObject([
      { ...entry, action: 'post.resend' },
      { ...entry, action: 'post.take_down' }
    ])
  })
})
