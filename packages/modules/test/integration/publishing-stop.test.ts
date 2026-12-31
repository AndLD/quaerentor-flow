import { NETWORK, PUBLISHING_ACTION, stageQueue, type BotConfiguration } from '@quaerentor/contracts'
import { AT_STOP, DEFAULT_RUNNER_GROUP, PostBlockKind, RUN_STATE, STAGE } from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots, tokenPlace } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { BullMqJobQueue } from '../../src/queue/index.js'
import { PacedPublisher, sleepFor } from '../../src/publishing/application/paced-publisher.js'
import { PublishingStage } from '../../src/publishing/application/publishing-stage.js'
import { digestOutletOf } from '../../src/publishing/infrastructure/digest-outlet.js'
import { PrismaDeliveryRepository } from '../../src/publishing/infrastructure/prisma-delivery-repository.js'
import { PrismaRunEraser } from '../../src/publishing/infrastructure/prisma-run-eraser.js'
import { TelegramPublisher } from '../../src/publishing/infrastructure/telegram-publisher.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { Writings } from '../../src/writing/application/writings.js'
import { PrismaWrittenPostRepository } from '../../src/writing/infrastructure/prisma-written-post-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { RecordingQueue } from '../support/memory-runs.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { noFollower } from '../support/no-follower.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { FakeRewriter } from '../support/publishing/fake-rewriter.js'
import { TelegramStub } from '../support/publishing/telegram-stub.js'
import type { RecordedRequest, StubReply } from '../support/search/stubs/stub-server.js'
import { MemoryFixedItemRecords } from '../support/writing/fakes/memory-fixed-item-records.js'
import { createTestDatabase } from './support/test-database.js'

// The stop of a runner while it publishes (I-249), on a real Redis, a real store and the stub of Telegram: no post goes out twice, whatever the
// moment of the stop. A post of two channels goes out in two messages, one after the other.

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const SERVICE_TOKEN = '999999999:AAserviceBotToken0000000000000000000'
const LIVE_TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const TEST_TOKEN = '987654321:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const now = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => now }
let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

const [main] = ownerConfiguration.destinations
if (main === undefined) throw new Error('the configuration has a destination')
const channel = (id: string, address: string): BotConfiguration['destinations'][number] => ({
  ...main,
  id,
  channel: address,
  network: NETWORK.Telegram,
  mode: 'live'
})
const TWO_CHANNELS = [channel('live', '@news_one'), channel('test', '@news_two')]

/** A Telegram whose answer to the next message waits until the test gives it. */
class GatedTelegram extends TelegramStub {
  private gate: Promise<void> | undefined
  private opened = (): void => undefined

  /** The next message is held; the returned function lets its answer through. */
  hold(): () => void {
    this.gate = new Promise((resolve) => (this.opened = resolve))
    return this.opened
  }

  protected override handle(request: RecordedRequest): StubReply | Promise<StubReply> {
    const answer = super.handle(request)
    const gate = this.gate
    if (gate === undefined || request.path.endsWith('/getMe')) return answer
    this.gate = undefined
    return gate.then(() => answer)
  }
}

async function eventually(check: () => Promise<boolean>, ms = 8000): Promise<void> {
  const until = Date.now() + ms
  while (!(await check())) {
    if (Date.now() > until) throw new Error(`did not get there in ${String(ms)} ms`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

describe('the stop of a runner that publishes', () => {
  const telegram = new GatedTelegram()
  const url = process.env['TEST_REDIS_URL'] ?? ''
  const queues: BullMqJobQueue[] = []
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let bots: Bots
  let posts: PrismaWrittenPostRepository
  let newStage: () => PublishingStage
  let recording: RecordingQueue
  let botIds: string[]
  let nextBot = 0
  let prefix = ''
  let number = 0

  /** A runner's queue on the test's prefix, whose publishing consumer is the one of the service: it holds a job in the middle of a message at a stop. */
  async function runnerQueue(waitMs: number): Promise<BullMqJobQueue> {
    const queue = new BullMqJobQueue(url, prefix, waitMs)
    queues.push(queue)
    const stage = newStage()
    await queue.consume(
      stageQueue(STAGE.Publishing, DEFAULT_RUNNER_GROUP),
      ({ id, payload }) =>
        stage.handle(payload.runId, payload.action ?? PUBLISHING_ACTION.Publish, false, { jobId: id }),
      { atStop: AT_STOP.Hold }
    )
    return queue
  }

  /** A bot with two channels, and a run of it whose search and writing are done: two posts, one for each channel, wait to be published. */
  async function writtenRun(): Promise<string> {
    const botId = botIds[nextBot++] ?? ''
    await bots.create(ANN, {
      name: `Bot ${botId.slice(-2)}`,
      configuration: { ...ownerConfiguration, destinations: TWO_CHANNELS }
    })
    for (const [destination, token] of [
      ['live', LIVE_TOKEN],
      ['test', TEST_TOKEN]
    ] as const) {
      await new PrismaDestinationTokenRepository(database).save({
        botId,
        destinationId: destination,
        record: new FakeCipher().encrypt(token, tokenPlace(botId, destination)),
        hint: '…x',
        keyId: 'k',
        at: now
      })
    }
    const started = await runs.runNow(ANN, botId)
    if (!started.ok) throw new Error(`the run did not start: ${started.error}`)
    const runId = started.value.id
    for (const step of [STAGE.Search, STAGE.Writing] as const) {
      await runs.begin(runId, step)
      if (step === STAGE.Writing) {
        for (const destinationId of ['live', 'test']) {
          await posts.save({
            runId,
            destinationId,
            botId,
            blocks: [{ kind: PostBlockKind.Lines, lines: [`<b>Новини ${destinationId}</b>`, 'Перша'] }],
            createdAt: now
          })
        }
      }
      await runs.complete(runId, step)
    }
    return runId
  }

  const publish = (queue: BullMqJobQueue, runId: string): Promise<void> =>
    queue.send(stageQueue(STAGE.Publishing, DEFAULT_RUNNER_GROUP), { runId }, { id: `${runId}-publishing` })
  const messages = (): string[] =>
    telegram.calls.filter(({ method }) => method === 'sendMessage').map(({ body }) => String(body['chat_id']))
  /** Waits until the queue has no job at work, so that nothing of the test is still writing when its store goes. */
  const settled = (queue: BullMqJobQueue): Promise<void> =>
    eventually(async () => {
      const counts = await queue.counts(stageQueue(STAGE.Publishing, DEFAULT_RUNNER_GROUP))
      return counts.active === 0 && counts.waiting === 0
    })
  const stateOf = async (runId: string): Promise<string> =>
    (await database.run.findUniqueOrThrow({ where: { id: runId } })).state

  beforeAll(async () => {
    await telegram.start()
    const test = await createTestDatabase('publishing_stop')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    botIds = Array.from({ length: 20 }, (_, n) => `00000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}`)
    recording = new RecordingQueue()
    let created = 0
    bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(recording),
      clock,
      () => botIds[created++] ?? '',
      largeLimits()
    )
    runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      recording,
      clock,
      newId,
      { pauseAfterFailures: 3 },
      { runsPer24Hours: () => Promise.resolve(50) },
      new RecordingNotifier()
    )
    posts = new PrismaWrittenPostRepository(database)
    // Each runner has a stage of its own, with its own locks, as each process has
    newStage = () =>
      new PublishingStage(
        runs,
        bots,
        new BotSecrets(new PrismaDestinationTokenRepository(database), new MemoryRequestSecrets(), new FakeCipher()),
        new Writings(posts, new MemoryFixedItemRecords()),
        new PrismaDeliveryRepository(database),
        new PacedPublisher(new TelegramPublisher(telegram.url), clock, sleepFor),
        recording,
        clock,
        createLogger({ service: 'runner', level: 'silent' }),
        new PrismaRunEraser(database),
        new RecordingNotifier(),
        new FakeRewriter(() => Promise.resolve(1)),
        digestOutletOf(database, SERVICE_TOKEN, { digestAllowed: () => Promise.resolve(true) }),
        noFollower
      )
  })

  afterAll(async () => {
    await telegram.stop()
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    number += 1
    prefix = `publishing-stop-${process.env['JEST_WORKER_ID'] ?? '1'}-${String(number)}`
    telegram.calls.length = 0
  })

  afterEach(async () => {
    await Promise.all(queues.splice(0).map((queue) => queue.close()))
  })

  it('stops between two messages and gives the job back: the next runner sends the second message alone', async () => {
    const runId = await writtenRun()
    const release = telegram.hold()
    const first = await runnerQueue(3000)
    await publish(first, runId)
    await eventually(() => Promise.resolve(messages().length === 1))

    // The first message is out and its answer is awaited: the stop is asked now, and the answer comes after
    const stopped = first.stop()
    await new Promise((resolve) => setTimeout(resolve, 100))
    release()

    expect(await stopped).toEqual({ givenBack: 1, held: 0 })
    expect(await stateOf(runId)).toBe(RUN_STATE.Publishing)
    expect(messages()).toEqual(['@news_one'])
    const second = await runnerQueue(3000)
    await eventually(async () => (await stateOf(runId)) === RUN_STATE.Published)
    expect(messages()).toEqual(['@news_one', '@news_two'])
    await settled(second)
  })

  it('holds the job when the stop comes in the middle of a message that Telegram has not answered, and sends nothing twice', async () => {
    const runId = await writtenRun()
    const release = telegram.hold()
    const first = await runnerQueue(300)
    await publish(first, runId)
    await eventually(() => Promise.resolve(messages().length === 1))

    const stopped = await first.stop()
    const second = await runnerQueue(300)
    await new Promise((resolve) => setTimeout(resolve, 1000))

    expect(stopped).toEqual({ givenBack: 0, held: 1 })
    expect(await stateOf(runId)).toBe(RUN_STATE.Publishing)
    expect(messages()).toEqual(['@news_one'])
    expect(await first.counts(stageQueue(STAGE.Publishing, DEFAULT_RUNNER_GROUP))).toMatchObject({
      active: 1,
      waiting: 0
    })
    // The answer comes late, which a process that is gone would not see; one that lives sees the handler end at the next message, and the job goes
    // back to the queue then: the second runner sends the message that is left, and each goes out once
    release()
    await eventually(async () => (await stateOf(runId)) === RUN_STATE.Published)
    await settled(second)
    expect(messages()).toEqual(['@news_one', '@news_two'])
  })

  it('stops before the first message when the stop comes first: nothing is sent, and the next runner sends both once', async () => {
    const runId = await writtenRun()
    const first = new BullMqJobQueue(url, prefix, 1500)
    queues.push(first)
    // A runner that stops while its job begins: it takes the job and is stopped before its first message
    let began = (): void => undefined
    const arrived = new Promise<void>((resolve) => (began = resolve))
    const stage = newStage()
    let ended = Promise.resolve()
    await first.consume(
      stageQueue(STAGE.Publishing, DEFAULT_RUNNER_GROUP),
      ({ id, payload }) => {
        began()
        ended = (async () => {
          await new Promise((resolve) => setTimeout(resolve, 200))
          await stage.handle(payload.runId, PUBLISHING_ACTION.Publish, false, { jobId: id })
        })()
        return ended
      },
      { atStop: AT_STOP.Hold }
    )
    await publish(first, runId)
    await arrived

    const stopped = await first.stop()

    // Its handler may be in the store still when the stop is over; the test goes on when it has ended
    await ended.catch(() => undefined)
    expect(messages()).toEqual([])
    expect(stopped.givenBack).toBe(1)
    const second = await runnerQueue(3000)
    await eventually(async () => (await stateOf(runId)) === RUN_STATE.Published)
    await settled(second)
    expect(messages().sort()).toEqual(['@news_one', '@news_two'])
  })

  it('counts a message that is in flight as unanswered once the stop has waited two seconds, saves it so, and never sends it again', async () => {
    const runId = await writtenRun()
    // Telegram takes the first message and does not answer: it may have gone out
    const release = telegram.hold()
    const first = await runnerQueue(3000)
    await publish(first, runId)
    await eventually(() => Promise.resolve(messages().length === 1))

    const began = Date.now()
    const stopped = await first.stop()

    // The handler gave up the message at STOP_ANSWER_MS, saved it unknown and ended at the next message: the job is given back, not held
    expect(Date.now() - began).toBeLessThan(3000)
    expect(stopped).toEqual({ givenBack: 1, held: 0 })
    const delivery = await database.delivery.findFirstOrThrow({ where: { runId, destinationId: 'live' } })
    expect(JSON.stringify(delivery.messages)).toContain('"unknown":true')
    const second = await runnerQueue(3000)
    await eventually(async () => (await stateOf(runId)) !== RUN_STATE.Publishing)
    await settled(second)
    expect(messages()).toEqual(['@news_one', '@news_two'])
    release()
  })
})
