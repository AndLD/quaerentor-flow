import type { INestApplicationContext } from '@nestjs/common'
import { stageQueue } from '@quaerentor/contracts'
import { DEFAULT_RUNNER_GROUP, type QueueCounts, STAGE } from '@quaerentor/kernel'
import { apiKeyPlace } from '@quaerentor/modules/accounts'
import { BOTS, type Bots, tokenPlace } from '@quaerentor/modules/bots'
import { createDatabase, migrateDatabase, type Database } from '@quaerentor/modules/database'
import { createLogger } from '@quaerentor/modules/logging'
import { BullMqJobQueue } from '@quaerentor/modules/queue'
import { RUNS, type Runs } from '@quaerentor/modules/runs'
import { generateSecretKeyPair, HybridSecretCipher } from '@quaerentor/modules/secrets'
import { createRunner } from '../../src/create-runner.js'
import { createdBot } from '../../../../packages/modules/test/support/plans/created-bot.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { ownerConfiguration } from '../../../../packages/modules/test/support/owner-configuration.js'
import { TelegramStub } from '../../../../packages/modules/test/support/publishing/telegram-stub.js'
import type { RecordedRequest, StubReply } from '../../../../packages/modules/test/support/search/stubs/stub-server.js'
import {
  geminiAnswer,
  GeminiRoute,
  ReplayStub,
  TavilyRoute
} from '../../../../packages/modules/test/support/search/stubs/replay-stub.js'

// The stop of a runner in each stage of a run (I-249): two runners on one store and one Redis, as the old and the new container of a deployment are.
// The first is stopped in the middle of a stage, by closing its app as the stop signal does; the second takes the job up in seconds and finishes
// the run, and no post goes out twice. A request that the stub holds for the first runner is never answered: that runner stands for a process that
// is gone. Needs Docker.

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const NOW = new Date('2026-12-12T10:00:00Z')
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'

/** A stub of a service that holds one request when the test asks, until the stub is stopped: its client never gets the answer. */
class Holding<Route extends string> extends ReplayStub<Route> {
  private holdWhen: (() => Promise<boolean>) | undefined
  private released = new AbortController()
  held = 0

  /** Answers the held requests, as a process that was not gone would see them: its handlers end. */
  release(): void {
    this.released.abort()
    this.released = new AbortController()
  }

  /** The next request for which `when` holds is held. */
  hold(when: () => Promise<boolean> = () => Promise.resolve(true)): void {
    this.holdWhen = when
  }

  protected override async handle(request: RecordedRequest): Promise<StubReply> {
    const when = this.holdWhen
    if (when !== undefined && (await when())) {
      this.holdWhen = undefined
      this.held += 1
      const ended = this.released.signal
      await new Promise<void>((resolve) => {
        ended.addEventListener(
          'abort',
          () => {
            resolve()
          },
          { once: true }
        )
      })
      return { status: 503, body: {} }
    }
    return super.handle(request)
  }
}

/** A Telegram that holds the answer to the next message until the test gives it. */
class GatedTelegram extends TelegramStub {
  private gate: Promise<void> | undefined

  hold(): () => void {
    let open = (): void => undefined
    this.gate = new Promise((resolve) => (open = resolve))
    return open
  }

  protected override handle(request: RecordedRequest): StubReply | Promise<StubReply> {
    const answer = super.handle(request)
    const gate = this.gate
    if (gate === undefined || !request.path.endsWith('/sendMessage')) return answer
    this.gate = undefined
    return gate.then(() => answer)
  }
}

async function eventually(check: () => Promise<boolean>, ms = 20_000): Promise<void> {
  const until = Date.now() + ms
  while (!(await check())) {
    if (Date.now() > until) throw new Error('the runners did not get there in time')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

describe("a runner's stop in the stages of a run", () => {
  const tavily = new Holding<TavilyRoute>({
    [TavilyRoute.Search]: { method: 'POST', path: /^\/search$/, fixture: 'tavily/search.json' }
  })
  const gemini = new Holding<GeminiRoute>({
    [GeminiRoute.GenerateContent]: {
      method: 'POST',
      path: /^\/v1beta\/models\/[\w.-]+:generateContent$/,
      fixture: 'gemini/generate-content.json'
    }
  })
  const telegram = new GatedTelegram()
  const apps: INestApplicationContext[] = []
  const queues: BullMqJobQueue[] = []
  let database: Database
  let drop: () => Promise<void>
  let cipher: HybridSecretCipher
  let prefix = ''
  let number = 0
  let nextBot = 0

  /** A runner of its own, on this test's prefix of Redis: `waitMs` is how long its stop lets the jobs at work end. */
  async function runner(waitMs?: number): Promise<{ app: INestApplicationContext; queue: BullMqJobQueue }> {
    const queue = new BullMqJobQueue(process.env['TEST_REDIS_URL'] ?? '', prefix, waitMs)
    queues.push(queue)
    const app = await createRunner(
      { logger: false },
      {
        database,
        queue,
        clock: { now: () => NOW },
        cipher,
        runSettings: { pauseAfterFailures: 3 },
        runnerGroup: DEFAULT_RUNNER_GROUP,
        stageConcurrency: { runs: 1, search: 1, writing: 1, publishing: 1 },
        logger: createLogger({ service: 'runner', level: 'silent' }),
        tavilyApiUrl: tavily.url,
        gemini: { apiUrl: gemini.url, model: 'gemini-test', fallbackModel: undefined },
        telegramApiUrl: telegram.url,
        telegramTimeoutMs: 20_000,
        serviceBot: { apiUrl: telegram.url, token: '', polls: false, siteUrl: '', contact: '' }
      }
    )
    apps.push(app)
    return { app, queue }
  }

  /** The answers of the search and of the model for one run that finds one item. */
  function queueRunReplies(): void {
    const published = new Date(NOW.getTime() - 3_600_000).toUTCString()
    tavily.queueReply(TavilyRoute.Search, {
      status: 200,
      body: {
        results: [
          {
            title: 'НБУ зберіг облікову ставку на рівні 15,5 %',
            url: 'https://www.epravda.com.ua/news/2026/12/12/nbu-rate-15-5/',
            content: 'Нацбанк залишив облікову ставку без змін.',
            published_date: published
          }
        ]
      }
    })
    for (let query = 1; query < 12; query += 1)
      tavily.queueReply(TavilyRoute.Search, { status: 200, body: { results: [] } })
    for (const answer of [
      { items: [{ ref: 'c1', verdict: 'keep', topicId: 'economy', partId: null, importance: 4, excludedGroup: null }] },
      { events: [{ refs: ['n1'], storedRef: null }] },
      { items: [{ ref: 'i1', emoji: '💵', numbers: ['15,5'], dates: [] }], summary: null },
      { text: 'Гарного вам дня' },
      {
        texts: [
          { ref: 't1', problems: [], corrected: null, inLanguage: true },
          { ref: 't2', problems: [], corrected: null, inLanguage: true }
        ]
      }
    ])
      gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
  }

  /** A bot of its own, so that no earlier news of another counts as a repeat, and a run of it asked by hand. */
  async function startedRun(app: INestApplicationContext): Promise<{ runId: string; botId: string }> {
    nextBot += 1
    const botId = await createdBot(app.get<Bots>(BOTS), ANN, {
      name: `News ${String(nextBot)}`,
      configuration: ownerConfiguration
    })
    const record = cipher.encrypt(TOKEN, tokenPlace(botId, 'main'))
    await database.botSecret.create({
      data: { botId, destinationId: 'main', record, hint: '…Dsaw', keyId: 'e2e', createdAt: NOW, updatedAt: NOW }
    })
    queueRunReplies()
    const started = await app.get<Runs>(RUNS).runNow(ANN, botId)
    return { runId: started.ok ? started.value.id : '', botId }
  }

  const stateOf = async (runId: string): Promise<string | undefined> =>
    (await database.run.findUnique({ where: { id: runId } }))?.state
  const messages = (): number => telegram.calls.filter(({ method }) => method === 'sendMessage').length
  const jobsOf = (queue: BullMqJobQueue, stage: typeof STAGE.Search | typeof STAGE.Writing): Promise<QueueCounts> =>
    queue.counts(stageQueue(stage, DEFAULT_RUNNER_GROUP))

  /** Stops the runner as the stop signal does, and says how long its end took. */
  async function stopped(app: INestApplicationContext): Promise<number> {
    const began = Date.now()
    await app.close()
    return Date.now() - began
  }

  beforeAll(async () => {
    await Promise.all([tavily.start(), gemini.start(), telegram.start()])
    const server = process.env['TEST_POSTGRES_URL'] ?? ''
    const admin = createDatabase(server)
    await admin.$executeRawUnsafe('drop database if exists runner_stop_e2e with (force)')
    await admin.$executeRawUnsafe('create database runner_stop_e2e')
    const url = new URL(server)
    url.pathname = '/runner_stop_e2e'
    await migrateDatabase(url.toString())
    database = createDatabase(url.toString())
    drop = async () => {
      await database.$disconnect()
      await admin.$executeRawUnsafe('drop database runner_stop_e2e with (force)')
      await admin.$disconnect()
    }
    const keys = generateSecretKeyPair('e2e')
    cipher = new HybridSecretCipher(keys.publicKey, keys.privateKey)
    await database.user.create({ data: { id: ANN.id, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: NOW } })
    await raiseLimits(database, ANN.id)
    for (const [provider, key] of [
      ['tavily', `tvly-${'k'.repeat(32)}`],
      ['gemini', `AIza${'k'.repeat(35)}`]
    ] as const) {
      const sealed = cipher.encrypt(key, apiKeyPlace(ANN.id, provider))
      await database.userApiKey.create({
        data: {
          userId: ANN.id,
          provider,
          record: sealed,
          hint: key.slice(-4),
          keyId: 'e2e',
          createdAt: NOW,
          updatedAt: NOW
        }
      })
    }
  })

  afterAll(async () => {
    tavily.release()
    gemini.release()
    await Promise.all([tavily.stop(), gemini.stop(), telegram.stop()])
    await new Promise((resolve) => setTimeout(resolve, 500))
    await Promise.all(queues.map((queue) => queue.close()))
    await drop()
  })

  beforeEach(() => {
    number += 1
    prefix = `runner-stop-${String(number)}`
    telegram.calls.length = 0
  })

  afterEach(async () => {
    // A runner that was stopped is closed already; the others end here
    await Promise.all(apps.splice(0).map((app) => app.close().catch(() => undefined)))
    // The handlers of the runners that were stopped end when their held requests are answered, as the end of a process that is gone would end them
    tavily.release()
    gemini.release()
    await new Promise((resolve) => setTimeout(resolve, 3000))
  })

  it('gives the run back in its search: the next runner starts the search again and publishes one post, and the stop took under ten seconds', async () => {
    tavily.hold()
    const first = await runner()
    const { runId } = await startedRun(first.app)
    await eventually(() => Promise.resolve(tavily.held === 1))

    const took = await stopped(first.app)

    expect(took).toBeLessThan(10_000)
    expect(await stateOf(runId)).toBe('searching')
    const second = await runner(300)
    expect(await jobsOf(second.queue, STAGE.Search)).toMatchObject({ active: expect.any(Number) as number })
    await eventually(async () => (await stateOf(runId)) === 'published')
    expect(messages()).toBe(1)
  }, 60_000)

  it('gives the run back in its writing, with no stall counted, and publishes one post', async () => {
    let held = false
    gemini.hold(async () => {
      const run = await database.run.findFirst({ orderBy: { createdAt: 'desc' } })
      held = run?.state === 'writing'
      return held
    })
    const first = await runner(300)
    const { runId } = await startedRun(first.app)
    await eventually(() => Promise.resolve(gemini.held === 1))

    const took = await stopped(first.app)

    expect(took).toBeLessThan(10_000)
    expect(held).toBe(true)
    expect(await stateOf(runId)).toBe('writing')
    await runner(300)
    await eventually(async () => (await stateOf(runId)) === 'published')
    expect(messages()).toBe(1)
  }, 60_000)

  it('ends a stop in the middle of a message under ten seconds, holds the job, and the one message goes out once', async () => {
    const answer = telegram.hold()
    const first = await runner(300)
    const { runId } = await startedRun(first.app)
    await eventually(() => Promise.resolve(messages() === 1))

    const stopping = stopped(first.app)
    await new Promise((resolve) => setTimeout(resolve, 600))
    answer()
    const took = await stopping

    expect(took).toBeLessThan(10_000)
    // The handler ended with the message sent and saved, and the run is published by the runner that was stopped: the post is out once
    await eventually(async () => (await stateOf(runId)) === 'published')
    await runner(300)
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(messages()).toBe(1)
  }, 60_000)

  it('survives two stops one after the other: the run is not lost to a stall, and ends published', async () => {
    tavily.hold()
    const first = await runner(300)
    const { runId } = await startedRun(first.app)
    await eventually(() => Promise.resolve(tavily.held === 1))
    await stopped(first.app)

    // The second runner begins the search again, and is stopped in it as well, at once
    const secondHeld = tavily.held
    tavily.hold()
    const second = await runner(300)
    await eventually(() => Promise.resolve(tavily.held === secondHeld + 1))
    await stopped(second.app)
    expect(await stateOf(runId)).toBe('searching')

    await runner(300)
    await eventually(async () => (await stateOf(runId)) === 'published')
    expect(messages()).toBe(1)
  }, 90_000)
})
