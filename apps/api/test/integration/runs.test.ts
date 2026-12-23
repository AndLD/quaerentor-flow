import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  botSchema,
  botStatisticsSchema,
  runDetailSchema,
  runListSchema,
  runSchema,
  runsQueue,
  stageQueue,
  type Bot
} from '@quaerentor/contracts'
import { STAGE, type Clock } from '@quaerentor/kernel'
import { BOTS, type Bots } from '@quaerentor/modules/bots'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { type CandidateRecord, RUNS, type Runs } from '@quaerentor/modules/runs'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { testServices } from '../support/services.js'
import { createTestDatabase } from './support/test-database.js'

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const HOUR = 60 * 60 * 1000

describe("the API's runs", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()
  let queue: InMemoryJobQueue
  let now = new Date('2026-12-12T10:00:00Z')
  const clock: Clock = { now: () => now }

  async function call(
    method: string,
    path: string,
    body?: unknown,
    user: SignedInUser = ANN
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: user.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const createBot = async (): Promise<Bot> =>
    botSchema.parse((await call('POST', '/bots', { name: 'News', configuration: owner })).body)

  /** Ends every unfinished run, as its stages would. */
  const finishRuns = (): Promise<unknown> =>
    database.run.updateMany({ where: { state: 'queued' }, data: { state: 'published' } })

  beforeAll(async () => {
    const test = await createTestDatabase('api_runs')
    database = test.database
    drop = test.drop
    queue = new InMemoryJobQueue()
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, queue, clock, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    await raiseLimits(database, ANN.id)
    BOB = await signedIn(url, cognito, 'bob@example.com')
  })

  beforeEach(async () => {
    await database.delivery.deleteMany()
    await database.writtenPost.deleteMany()
    await database.run.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it("runs a bot now and sends its search to the stage's queue, and refuses a sixth run in 24 hours", async () => {
    const bot = await createBot()
    const searches: string[] = []
    await queue.consume(stageQueue(STAGE.Search), ({ payload }) => {
      searches.push(payload.runId)
      return Promise.resolve()
    })

    const started = runSchema.parse((await call('POST', `/bots/${bot.id}/runs`)).body)
    const running = await call('POST', `/bots/${bot.id}/runs`)
    await finishRuns()
    for (let hour = 1; hour < 5; hour += 1) {
      now = new Date(now.getTime() + HOUR)
      await call('POST', `/bots/${bot.id}/runs`)
      await finishRuns()
    }
    const sixth = await call('POST', `/bots/${bot.id}/runs`)
    await queue.runPending()

    expect(started).toMatchObject({ botId: bot.id, trigger: 'manual', state: 'queued', botVersion: 1 })
    expect(started).not.toHaveProperty('byAdmin')
    expect([running.status, apiErrorSchema.parse(running.body).code]).toEqual([409, 'run_in_progress'])
    expect([sixth.status, apiErrorSchema.parse(sixth.body).code]).toEqual([429, 'run_limit'])
    expect(searches).toHaveLength(5)
    expect(searches).toContain(started.id)
    const runs = runListSchema.parse((await call('GET', `/bots/${bot.id}/runs`)).body).runs
    expect(runs.map((run) => run.state).sort()).toEqual([...Array<string>(5).fill('published'), 'skipped', 'skipped'])
  })

  it("previews only the caller's own bot, counting it against the runs of 24 hours", async () => {
    const bot = await createBot()

    const foreign = await call('POST', `/bots/${bot.id}/runs/preview`, undefined, BOB)
    const preview = runSchema.parse((await call('POST', `/bots/${bot.id}/runs/preview`)).body)
    const running = await call('POST', `/bots/${bot.id}/runs/preview`)
    await finishRuns()
    for (let count = 0; count < 4; count += 1) {
      await call('POST', `/bots/${bot.id}/runs/preview`)
      await finishRuns()
    }
    const sixth = await call('POST', `/bots/${bot.id}/runs`)

    expect([foreign.status, apiErrorSchema.parse(foreign.body).code]).toEqual([404, 'not_found'])
    expect(preview).toMatchObject({ botId: bot.id, trigger: 'preview', state: 'queued' })
    expect([running.status, apiErrorSchema.parse(running.body).code]).toEqual([409, 'preview_in_progress'])
    expect([sixth.status, apiErrorSchema.parse(sixth.body).code]).toEqual([429, 'run_limit'])
  })

  it('refuses a run now while a preview is writing, naming the preview, and keeps the press as skipped', async () => {
    const bot = await createBot()
    const preview = runSchema.parse((await call('POST', `/bots/${bot.id}/runs/preview`)).body)

    const pressed = await call('POST', `/bots/${bot.id}/runs`)

    expect([pressed.status, apiErrorSchema.parse(pressed.body).code]).toEqual([409, 'preview_in_progress'])
    const runs = runListSchema.parse((await call('GET', `/bots/${bot.id}/runs`)).body).runs
    expect(runs.map(({ trigger, state, skipReason }) => [trigger, state, skipReason]).sort()).toEqual([
      ['manual', 'skipped', 'running'],
      ['preview', 'queued', undefined]
    ])
    expect(runs.find(({ state }) => state === 'queued')?.id).toBe(preview.id)
  })

  it('starts one run when a schedule ticks while its user runs the bot', async () => {
    const bot = await createBot()

    const [answer] = await Promise.all([
      call('POST', `/bots/${bot.id}/runs`),
      app.get<Runs>(RUNS).startScheduled(bot.id),
      app.get<Runs>(RUNS).startScheduled(bot.id)
    ])

    expect(await database.run.count({ where: { botId: bot.id, state: 'queued' } })).toBe(1)
    expect(await database.run.count({ where: { botId: bot.id, state: 'skipped', skipReason: 'running' } })).toBe(2)
    expect([200, 409]).toContain(answer.status)
  })

  it('marks a run that a delivery reached a channel for, and not one that a copy of 0.1.1 left with none (I-159)', async () => {
    const bot = await createBot()
    const sent = runSchema.parse((await call('POST', `/bots/${bot.id}/runs`)).body)
    await finishRuns()
    now = new Date(now.getTime() + HOUR)
    const imported = runSchema.parse((await call('POST', `/bots/${bot.id}/runs`)).body)
    await finishRuns()
    await database.delivery.create({
      data: {
        runId: sent.id,
        destinationId: 'main',
        botId: bot.id,
        chat: '@owner_channel',
        messages: [{ kind: 'text', body: '<b>News</b>', id: 7 }],
        state: 'delivered',
        deliveredAt: now,
        createdAt: now,
        updatedAt: now
      }
    })

    const runs = runListSchema.parse((await call('GET', `/bots/${bot.id}/runs`)).body).runs

    expect(runs.map(({ id, state, delivered }) => [id, state, delivered])).toEqual(
      expect.arrayContaining([
        [sent.id, 'published', true],
        [imported.id, 'published', undefined]
      ])
    )
  })

  it("answers a run's breakdown and posts to its bot's user alone", async () => {
    const bot = await createBot()
    const other = await createBot()
    const run = runSchema.parse((await call('POST', `/bots/${bot.id}/runs`)).body)
    await judgedCandidates(run.id)
    await database.writtenPost.create({
      data: {
        runId: run.id,
        destinationId: 'main',
        botId: bot.id,
        blocks: [{ kind: 'lines', lines: ['<b>News</b>'] }],
        createdAt: now
      }
    })
    await database.delivery.create({
      data: {
        runId: run.id,
        destinationId: 'main',
        botId: bot.id,
        chat: '@owner_channel',
        messages: [{ kind: 'text', body: '<b>News</b>', id: 7 }],
        state: 'delivered',
        deliveredAt: now,
        createdAt: now,
        updatedAt: now
      }
    })
    const path = `/bots/${bot.id}/runs/${run.id}`

    const detail = runDetailSchema.parse((await call('GET', path)).body)

    expect(detail.run.id).toBe(run.id)
    expect(detail.topics).toEqual([
      expect.objectContaining({
        found: 2,
        excluded: 1,
        taken: 1,
        byGroup: [{ group: 'war', count: 1 }],
        bySource: [{ source: 'tavily', count: 2 }]
      })
    ])
    expect(detail.kept).toEqual([expect.objectContaining({ title: 'Kept', importance: 4, fate: 'taken' })])
    expect(detail.posts).toEqual([
      expect.objectContaining({
        destinationId: 'main',
        channel: '@owner_channel',
        state: 'delivered',
        messages: [{ kind: 'text', body: '<b>News</b>', sent: true, unknown: false }]
      })
    ])
    for (const [method, asked, user] of [
      ['GET', path, BOB],
      ['POST', `${path}/take-down`, BOB],
      ['POST', `${path}/resend`, BOB],
      ['GET', `/bots/${other.id}/runs/${run.id}`, ANN],
      ['GET', `/bots/${bot.id}/runs/not-a-run`, ANN],
      ['POST', `/bots/${bot.id}/runs/not-a-run/take-down`, ANN]
    ] as const) {
      expect([method, asked, (await call(method, asked, undefined, user)).status]).toEqual([method, asked, 404])
    }
  })

  /** A run's candidates as its search records them and its writing judges them: one taken and one excluded. */
  async function judgedCandidates(runId: string): Promise<void> {
    const runs = app.get<Runs>(RUNS)
    const found = (title: string): CandidateRecord => ({
      topicId: 'economy',
      query: 'economy',
      title,
      link: `https://a.example/${title}`,
      source: 'a.example',
      summary: '',
      publishedAt: now,
      foundBy: ['tavily'],
      fate: 'found'
    })
    await runs.recordCandidates(runId, [found('Kept'), found('Off')])
    await runs.judgeCandidates(runId, [
      { position: 0, fate: 'taken', importance: 4, keptIn: { topicId: 'economy' } },
      { position: 1, fate: 'excluded', excludedGroup: 'war' }
    ])
  }

  it("counts the posts of a bot for its user alone, not those of another user's bot", async () => {
    const mine = await createBot()
    await raiseLimits(database, BOB.id)
    const bobs = botSchema.parse((await call('POST', '/bots', { name: 'Bob news', configuration: owner }, BOB)).body)
    const publish = async (botId: string, userId: string, chat: string, trigger: string): Promise<void> => {
      const run = await database.run.create({
        data: {
          id: randomUUID(),
          botId,
          userId,
          botVersion: 1,
          trigger,
          state: 'published',
          stages: {},
          createdAt: now,
          updatedAt: now
        }
      })
      await database.delivery.create({
        data: {
          runId: run.id,
          destinationId: 'main',
          botId,
          chat,
          messages: [],
          state: 'delivered',
          deliveredAt: now,
          createdAt: now,
          updatedAt: now
        }
      })
    }
    await publish(mine.id, ANN.id, '@ann_news', 'schedule')
    await publish(bobs.id, BOB.id, '@bob_news', 'schedule')
    await publish(bobs.id, BOB.id, '@bob_news', 'manual')

    const own = botStatisticsSchema.parse((await call('GET', `/bots/${mine.id}/statistics`)).body)
    const theirs = botStatisticsSchema.parse((await call('GET', `/bots/${bobs.id}/statistics`, undefined, BOB)).body)

    expect(own.periods.today).toMatchObject({ published: 1, rejected: 0, deleted: 0 })
    expect(own.channels).toMatchObject([{ chat: '@ann_news', today: { published: 1, deleted: 0 } }])
    expect(theirs.periods.today.published).toBe(2)
    expect(theirs.channels).toMatchObject([{ chat: '@bob_news', last30Days: { published: 2 } }])
    expect((await call('GET', `/bots/${bobs.id}/statistics`)).status).toBe(404)
    expect((await call('GET', '/bots/not-an-id/statistics')).status).toBe(404)
  })

  it('pauses a bot, which then neither runs nor keeps its schedule, and resumes it', async () => {
    const bot = await createBot()
    const scheduled = (): Promise<string[]> => queue.scheduleIds(runsQueue())

    expect(await scheduled()).toEqual(expect.arrayContaining([`${bot.id}@0700`, `${bot.id}@1600`]))
    expect(botSchema.parse((await call('POST', `/bots/${bot.id}/pause`)).body)).toMatchObject({
      state: 'paused',
      pauseReason: 'user'
    })
    await app.get<Runs>(RUNS).startScheduled(bot.id)
    expect(await database.run.count({ where: { botId: bot.id } })).toBe(0)
    expect(runSchema.parse((await call('POST', `/bots/${bot.id}/runs`)).body)).toMatchObject({ trigger: 'manual' })
    expect(botSchema.parse((await call('GET', `/bots/${bot.id}`)).body)).toMatchObject({ state: 'paused' })
    expect((await scheduled()).filter((id) => id.startsWith(bot.id))).toEqual([])
    expect(botSchema.parse((await call('POST', `/bots/${bot.id}/resume`)).body).state).toBe('active')
    expect((await scheduled()).filter((id) => id.startsWith(bot.id))).toHaveLength(2)
    expect((await call('POST', '/bots/not-an-id/pause')).status).toBe(404)
    expect((await call('GET', '/bots/not-an-id/runs')).status).toBe(404)
  })

  it('rebuilds the schedules in the queue from the store', async () => {
    const bot = await createBot()
    for (const id of await queue.scheduleIds(runsQueue())) await queue.unschedule(runsQueue(), id)

    await app.get<Bots>(BOTS).reconcileSchedules()

    expect(await queue.scheduleIds(runsQueue())).toEqual([`${bot.id}@0700`, `${bot.id}@1600`])
  })
})
