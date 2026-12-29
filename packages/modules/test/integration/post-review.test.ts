import { noFollower } from '../support/no-follower.js'
import { NETWORK, PUBLISHING_ACTION, type BotConfiguration } from '@quaerentor/contracts'
import {
  DEFAULT_REVIEW_RULES,
  PostBlockKind,
  type ReviewRules,
  REVIEW_STATE,
  RUN_STATE,
  STAGE
} from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots, tokenPlace } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import type { User } from '../../src/accounts/index.js'
import { PostReviewsController } from '../../src/publishing/interfaces/post-reviews.controller.js'
import { PublishingStageConsumer } from '../../src/publishing/interfaces/publishing-stage.consumer.js'
import { RunReports } from '../../src/publishing/application/run-reports.js'
import { runAnswerOf } from '../../src/runs/index.js'
import { ONE_JOB_A_STAGE } from '../support/stage-concurrency.js'
import { DIGEST_CHANNEL, MAINTENANCE_TASK, maintenanceQueue } from '@quaerentor/contracts'
import { PostReviews, REVIEW_FAILURE } from '../../src/publishing/application/post-reviews.js'
import { PublishingStage } from '../../src/publishing/application/publishing-stage.js'
import { digestOutletOf } from '../../src/publishing/infrastructure/digest-outlet.js'
import { PrismaDeliveryRepository } from '../../src/publishing/infrastructure/prisma-delivery-repository.js'
import { PrismaItemStore } from '../../src/writing/infrastructure/prisma-item-store.js'
import { PrismaRunEraser } from '../../src/publishing/infrastructure/prisma-run-eraser.js'
import { TelegramPublisher } from '../../src/publishing/infrastructure/telegram-publisher.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { Writings } from '../../src/writing/application/writings.js'
import { PrismaWrittenPostRepository } from '../../src/writing/infrastructure/prisma-written-post-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { FakeRewriter } from '../support/publishing/fake-rewriter.js'
import { TelegramStub } from '../support/publishing/telegram-stub.js'
import { RecordingQueue } from '../support/memory-runs.js'
import { MemoryFixedItemRecords } from '../support/writing/fakes/memory-fixed-item-records.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
/** The signed-in user as the controller takes it: it reads the id alone. */
const ANN_USER = ANN as unknown as User
const BEN = '00000000-0000-4000-8000-00000000000e'
const SERVICE_TOKEN = '999999999:AAserviceBotToken0000000000000000000'
const LIVE_TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const TEST_TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDtst'
const HOUR = 3_600_000
let now = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => now }
let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
const later = (ms: number): void => {
  now = new Date(now.getTime() + ms)
}

const [main] = ownerConfiguration.destinations
if (main === undefined) throw new Error('the configuration has a destination')
const channel = (
  id: string,
  address: string,
  mode: 'live' | 'test' | 'off' = 'live'
): BotConfiguration['destinations'][number] => ({
  ...main,
  id,
  channel: address,
  network: NETWORK.Telegram,
  mode
})
const TWO_CHANNELS = [channel('live', '@news_one'), channel('test', '@news_two')]
const lines = (...texts: string[]): { kind: typeof PostBlockKind.Lines; lines: string[] }[] => [
  { kind: PostBlockKind.Lines, lines: texts }
]

/** The review before publishing (task 24.1) against a real store and the stub of Telegram. */
describe('the review of a post before it is published', () => {
  const telegram = new TelegramStub()
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let stage: PublishingStage
  let reviews: PostReviews
  let posts: PrismaWrittenPostRepository
  let bots: Bots
  let rewriter: FakeRewriter
  let queue: RecordingQueue
  let botIds: string[]
  let nextBot = 0
  let notifier: RecordingNotifier

  const botOf = async (
    review: boolean,
    destinations = TWO_CHANNELS,
    reviewRules: ReviewRules = DEFAULT_REVIEW_RULES
  ): Promise<string> => {
    const id = botIds[nextBot++] ?? ''
    await bots.create(ANN, {
      name: `Bot ${id.slice(-2)}`,
      configuration: { ...ownerConfiguration, reviewBeforePublishing: review, reviewRules, destinations }
    })
    const place = new PrismaDestinationTokenRepository(database)
    for (const [destination, token] of [
      ['live', LIVE_TOKEN],
      ['test', TEST_TOKEN]
    ] as const) {
      await place.save({
        botId: id,
        destinationId: destination,
        record: new FakeCipher().encrypt(token, tokenPlace(id, destination)),
        hint: '…x',
        keyId: 'k',
        at: now
      })
    }
    return id
  }

  /** What the writing stage does for a run that waits: its stages up to the posts, ended as the switch says. */
  async function writtenRun(
    botId: string,
    destinationIds: readonly string[] = ['live', 'test'],
    ending: typeof RUN_STATE.AwaitingReview | null = RUN_STATE.AwaitingReview,
    reviewRules?: ReviewRules
  ): Promise<string> {
    const started = await runs.runNow(ANN, botId)
    if (!started.ok) throw new Error(`the run did not start: ${started.error}`)
    const runId = started.value.id
    for (const step of [STAGE.Search, STAGE.Writing] as const) {
      await runs.begin(runId, step)
      if (step === STAGE.Writing) {
        for (const destinationId of destinationIds) {
          await posts.save({
            runId,
            destinationId,
            botId,
            blocks: lines(`<b>Новини ${destinationId}</b>`, 'Перша'),
            createdAt: now
          })
        }
      }
      await runs.complete(
        runId,
        step,
        step === STAGE.Writing ? (ending ?? undefined) : undefined,
        undefined,
        reviewRules
      )
    }
    return runId
  }

  const texts = (): unknown[] =>
    telegram.calls
      .filter(({ method }) => method === 'sendMessage')
      .map(({ token, body }) => [token, body['chat_id'], body['text']])
  const run = (runId: string): Promise<{ state: string }> => database.run.findUniqueOrThrow({ where: { id: runId } })
  const review = (
    runId: string
  ): Promise<{
    state: string
    edited: boolean
    decidedBy: string | null
    itemsFreed: boolean
    expiresAt: Date | null
  }> => database.runReview.findUniqueOrThrow({ where: { runId } })
  /** Runs the job that the press of Publish sent. */
  const publishJob = (runId: string): Promise<void> => stage.handle(runId, PUBLISHING_ACTION.Publish, false)

  beforeAll(async () => {
    await telegram.start()
    const test = await createTestDatabase('post_review')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    await createUser(database, BEN, now)
    botIds = Array.from({ length: 80 }, (_, n) => `00000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}`)
    queue = new RecordingQueue()
    notifier = new RecordingNotifier()
    let created = 0
    bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(queue),
      clock,
      () => botIds[created++] ?? '',
      largeLimits()
    )
    runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      queue,
      clock,
      newId,
      { pauseAfterFailures: 3 },
      { runsPer24Hours: () => Promise.resolve(50) },
      notifier
    )
    posts = new PrismaWrittenPostRepository(database)
    const writings = new Writings(posts, new MemoryFixedItemRecords())
    rewriter = new FakeRewriter(() => Promise.resolve(1))
    reviews = new PostReviews(runs, bots, writings, clock)
    stage = new PublishingStage(
      runs,
      bots,
      new BotSecrets(new PrismaDestinationTokenRepository(database), new MemoryRequestSecrets(), new FakeCipher()),
      writings,
      new PrismaDeliveryRepository(database),
      new TelegramPublisher(telegram.url),
      queue,
      clock,
      createLogger({ service: 'runner', level: 'silent' }),
      new PrismaRunEraser(database),
      new RecordingNotifier(),
      rewriter,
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
    telegram.calls.length = 0
    queue.sent.length = 0
    rewriter.asked.length = 0
    later(2 * HOUR)
  })

  it('leaves a run waiting that would publish: ended, kept for 24 hours, sent to no channel, and the publishing never asked', async () => {
    const botId = await botOf(true)

    const runId = await writtenRun(botId)

    expect(await run(runId)).toMatchObject({ state: RUN_STATE.AwaitingReview })
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting, edited: false, decidedBy: null })
    expect((await database.runReview.findUniqueOrThrow({ where: { runId } })).expiresAt).toEqual(
      new Date(now.getTime() + 24 * HOUR)
    )
    expect(queue.sent.filter(({ queue: name }) => name.includes('publishing'))).toEqual([])
    expect(telegram.calls).toEqual([])
  })

  it('keeps a later run beside it, which starts where the waiting one ended and takes no item of it', async () => {
    const botId = await botOf(true)
    const first = await writtenRun(botId)

    const next = await runs.runNow(ANN, botId)

    const waiting = await database.run.findUniqueOrThrow({ where: { id: first } })
    expect(next.ok && next.value.timeWindow?.from).toEqual(waiting.windowTo)
    expect(await run(first)).toMatchObject({ state: RUN_STATE.AwaitingReview })
  })

  it('publishes the post as it was built when the user changed nothing, once to each live channel', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)

    const result = await reviews.publish(ANN, botId, runId, { edits: [] })

    expect(result.ok).toBe(true)
    await publishJob(runId)
    expect(texts()).toEqual([
      [LIVE_TOKEN, '@news_one', '<b>Новини live</b>\nПерша'],
      [TEST_TOKEN, '@news_two', '<b>Новини test</b>\nПерша']
    ])
    expect(await run(runId)).toMatchObject({ state: RUN_STATE.Published })
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Published, edited: false, decidedBy: ANN.id })
  })

  it('publishes the text the user left, records that it was edited and by whom, and keeps it as the post', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)

    const result = await reviews.publish(ANN, botId, runId, {
      edits: [{ destinationId: 'live', blocks: lines('<b>Мої новини</b>', 'Перша <i>змінена</i>') }]
    })

    expect(result.ok).toBe(true)
    await publishJob(runId)
    expect(texts()).toEqual([
      [LIVE_TOKEN, '@news_one', '<b>Мої новини</b>\nПерша <i>змінена</i>'],
      [TEST_TOKEN, '@news_two', '<b>Новини test</b>\nПерша']
    ])
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Published, edited: true, decidedBy: ANN.id })
    expect((await posts.ofRun(runId)).find(({ destinationId }) => destinationId === 'live')?.blocks).toEqual(
      lines('<b>Мої новини</b>', 'Перша <i>змінена</i>')
    )
  })

  it('publishes once however many presses at once: one wins, the others are told it was decided', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)

    const results = await Promise.all([1, 2, 3].map(() => reviews.publish(ANN, botId, runId, { edits: [] })))

    expect(results.filter(({ ok }) => ok)).toHaveLength(1)
    expect(results.flatMap((result) => (result.ok ? [] : [result.error.kind]))).toEqual([
      REVIEW_FAILURE.Decided,
      REVIEW_FAILURE.Decided
    ])
    expect(
      queue.sent.filter(({ queue: name, id }) => name.includes('publishing') && id === `${runId}-publishing`)
    ).toHaveLength(1)
    await publishJob(runId)
    await publishJob(runId)
    expect(texts()).toHaveLength(2)
  })

  it('refuses a user who is not the bot’s, and a run that never waited', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const plainBot = await botOf(false)
    const plain = await writtenRun(plainBot, ['live', 'test'], null)

    const other = { ...ANN, id: BEN }
    expect(await reviews.publish(other, botId, runId, { edits: [] })).toEqual({
      ok: false,
      error: { kind: REVIEW_FAILURE.NotFound }
    })
    expect(await reviews.discard(other, botId, runId)).toEqual({ ok: false, error: { kind: REVIEW_FAILURE.NotFound } })
    expect(await reviews.discard(ANN, plainBot, plain)).toEqual({ ok: false, error: { kind: REVIEW_FAILURE.NotFound } })
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting })
  })

  it('discards a post: it goes to no channel, and a later press of either changes nothing', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)

    const discarded = await reviews.discard(ANN, botId, runId)

    expect(discarded.ok && discarded.value.state).toBe(RUN_STATE.Discarded)
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Discarded, decidedBy: ANN.id })
    expect(await reviews.publish(ANN, botId, runId, { edits: [] })).toEqual({
      ok: false,
      error: { kind: REVIEW_FAILURE.Decided }
    })
    expect(await reviews.discard(ANN, botId, runId)).toEqual({ ok: false, error: { kind: REVIEW_FAILURE.Decided } })
    expect(telegram.calls).toEqual([])
    // Its stories stay taken, and its window covered: the next run starts where it ended
    const next = await runs.runNow(ANN, botId)
    const discardedRun = await database.run.findUniqueOrThrow({ where: { id: runId } })
    expect(next.ok && next.value.timeWindow?.from).toEqual(discardedRun.windowTo)
  })

  it('lets a post expire after 24 hours: never published, not by a press either, and the window stays covered', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    later(24 * HOUR)

    // A press at the moment of the time is up is refused before any sweep
    expect(await reviews.publish(ANN, botId, runId, { edits: [] })).toEqual({
      ok: false,
      error: { kind: REVIEW_FAILURE.Decided }
    })
    // The posts that earlier cases left waiting are past their time too
    expect(await stage.settleReviews()).toBeGreaterThanOrEqual(1)
    expect(await stage.settleReviews()).toBe(0)

    expect(await run(runId)).toMatchObject({ state: RUN_STATE.Expired })
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Expired, decidedBy: null })
    expect(telegram.calls).toEqual([])
    const next = await runs.runNow(ANN, botId)
    const expired = await database.run.findUniqueOrThrow({ where: { id: runId } })
    expect(next.ok && next.value.timeWindow?.from).toEqual(expired.windowTo)
  })

  it('keeps a post that is not yet 24 hours old waiting through a sweep', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    later(23 * HOUR)

    expect(await stage.settleReviews()).toBe(0)

    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting })
  })

  it('sends to the channels that are live at that moment alone, and refuses when none is', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const switchTo = async (destinationId: string, mode: 'live' | 'test' | 'off'): Promise<void> => {
      const bot = await bots.read(ANN, botId)
      if (!bot.ok) throw new Error('the bot exists')
      const { configuration, version } = bot.value
      const destinations = configuration.destinations.map((one) => (one.id === destinationId ? { ...one, mode } : one))
      await bots.update(ANN, botId, { version, configuration: { ...configuration, destinations } })
    }
    await switchTo('test', 'off')
    await switchTo('live', 'test')

    expect(await reviews.publish(ANN, botId, runId, { edits: [] })).toEqual({
      ok: false,
      error: { kind: REVIEW_FAILURE.NoLiveChannel }
    })
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting })

    await switchTo('live', 'live')
    expect((await reviews.publish(ANN, botId, runId, { edits: [] })).ok).toBe(true)
    await publishJob(runId)
    expect(texts()).toEqual([[LIVE_TOKEN, '@news_one', '<b>Новини live</b>\nПерша']])
  })

  it('sends nothing to a channel that was taken from the bot while the post waited', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const bot = await bots.read(ANN, botId)
    if (!bot.ok) throw new Error('the bot exists')
    const { configuration, version } = bot.value
    await bots.update(ANN, botId, {
      name: 'Changed',
      version,
      configuration: { ...configuration, destinations: configuration.destinations.filter(({ id }) => id === 'live') }
    })

    await reviews.publish(ANN, botId, runId, { edits: [] })
    await publishJob(runId)

    expect(texts()).toEqual([[LIVE_TOKEN, '@news_one', '<b>Новини live</b>\nПерша']])
  })

  it('goes on to the publishing through the recovery of broken runs when the job of a decided post was lost', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const decided = await runs.decideReview(runId, {
      outcome: 'publish',
      at: now,
      by: ANN.id,
      edited: false,
      edits: []
    })
    expect(decided?.state).toBe(RUN_STATE.Writing)
    queue.sent.length = 0
    later(11 * 60_000)

    await stage.recoverBrokenRuns()

    expect(queue.sent.map(({ id }) => id)).toContain(`${runId}-publishing`)
  })

  it('refuses a text that the network would read otherwise, an unknown channel and an empty post, and keeps the post waiting', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const publish = (destinationId: string, ...texts: string[]): ReturnType<PostReviews['publish']> =>
      reviews.publish(ANN, botId, runId, { edits: [{ destinationId, blocks: lines(...texts) }] })

    for (const text of [
      '<script>x</script>',
      'a < b',
      '<a href="javascript:alert(1)">x</a>',
      '<b>open',
      'one &nbsp; two'
    ]) {
      expect(await publish('live', text)).toMatchObject({ ok: false, error: { kind: REVIEW_FAILURE.EditRefused } })
    }
    expect(await publish('live', '', '  ')).toMatchObject({ ok: false, error: { kind: REVIEW_FAILURE.EditRefused } })
    expect(await publish('nowhere', 'text')).toMatchObject({ ok: false, error: { kind: REVIEW_FAILURE.EditRefused } })
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting })
    expect(telegram.calls).toEqual([])
  })

  it('sends again the text the user approved when no channel took it, and never writes the post again', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    await reviews.publish(ANN, botId, runId, {
      edits: [{ destinationId: 'live', blocks: lines('Мій текст') }]
    })
    telegram.queue(
      { status: 400, body: { ok: false, error_code: 400, description: 'Bad Request' } },
      { status: 400, body: { ok: false, error_code: 400, description: 'Bad Request' } }
    )
    await publishJob(runId)
    expect(await run(runId)).toMatchObject({ state: RUN_STATE.NotDelivered })
    telegram.calls.length = 0

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'resend-1' })

    expect(rewriter.asked).toEqual([])
    expect(texts()).toEqual([
      [LIVE_TOKEN, '@news_one', 'Мій текст'],
      [TEST_TOKEN, '@news_two', '<b>Новини test</b>\nПерша']
    ])
    expect(await run(runId)).toMatchObject({ state: RUN_STATE.Published })
  })

  it('counts a waiting run once in the plan’s runs, and a published one as published only when it goes out', async () => {
    const botId = await botOf(true)
    const before = await database.run.count({ where: { botId } })
    const runId = await writtenRun(botId)

    expect(await database.run.count({ where: { botId } })).toBe(before + 1)
    expect(await database.run.count({ where: { botId, state: RUN_STATE.Published } })).toBe(0)
    await reviews.publish(ANN, botId, runId, { edits: [] })
    await publishJob(runId)
    expect(await database.run.count({ where: { botId, state: RUN_STATE.Published } })).toBe(1)
  })

  it('takes a published post down and deletes it past the retention from its publishing, as any post', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    await reviews.publish(ANN, botId, runId, { edits: [] })
    await publishJob(runId)
    const delivery = await database.delivery.findFirstOrThrow({ where: { runId } })
    expect(delivery.deliveredAt).toEqual(now)
    telegram.calls.length = 0

    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false)

    expect(telegram.calls.map(({ method }) => method)).toEqual(['deleteMessage', 'deleteMessage'])
  })

  it('goes with a run that an admin clears and with the account that is erased', async () => {
    const botId = await botOf(true)
    const waiting = await writtenRun(botId)

    await new PrismaRunEraser(database).erase(waiting, 0)

    expect(await database.runReview.count({ where: { runId: waiting } })).toBe(0)
    const another = await writtenRun(botId)
    await database.run.deleteMany({ where: { userId: ANN.id } })
    expect(await database.runReview.count({ where: { runId: another } })).toBe(0)
  })

  it('shows the blocks of a waiting post in the report of its run, and none of a decided one', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    expect((await posts.ofRun(runId)).map(({ blocks }) => blocks)).toHaveLength(2)
    const found = await runs.ofBot(ANN, botId, runId)
    expect(found?.review).toMatchObject({ state: REVIEW_STATE.Waiting })
    expect(found?.review?.expiresAt).toEqual(new Date(now.getTime() + 24 * HOUR))
  })

  it('answers its user through the controller, and each refusal by its code', async () => {
    const botId = await botOf(true)
    const controller = new PostReviewsController(reviews)
    const edit = (...texts: string[]): { destinationId: string; blocks: ReturnType<typeof lines> } => ({
      destinationId: 'live',
      blocks: lines(...texts)
    })
    const first = await writtenRun(botId)
    const second = await writtenRun(botId)

    await expect(controller.publish(ANN_USER, botId, 'not-a-run', { edits: [] })).rejects.toMatchObject({ status: 404 })
    await expect(controller.publish(ANN_USER, botId, first, { edits: [edit('<b>x')] })).rejects.toMatchObject({
      status: 422,
      response: { code: 'review_edit_refused', destinationId: 'live' }
    })
    expect(await controller.publish(ANN_USER, botId, first, { edits: [] })).toEqual({ queued: true })
    await expect(controller.publish(ANN_USER, botId, first, { edits: [] })).rejects.toMatchObject({
      status: 409,
      response: { code: 'review_decided' }
    })
    const discarded = await controller.discard(ANN_USER, botId, second)
    expect(discarded).toMatchObject({
      state: 'discarded',
      review: { state: 'discarded', decidedBy: ANN.id, edited: false }
    })
    expect(discarded.review?.decidedAt).toEqual(now.toISOString())
  })

  it('answers 409 when no channel is live, from the controller too', async () => {
    const botId = await botOf(true, [channel('live', '@news_one', 'live'), channel('test', '@news_two', 'test')])
    const runId = await writtenRun(botId, ['test'])

    await expect(
      new PostReviewsController(reviews).publish(ANN_USER, botId, runId, { edits: [] })
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'review_no_live_channel' }
    })
  })

  it('gives an admin’s report no blocks, and the user’s the blocks of a waiting post only', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const reports = new RunReports(
      runs,
      bots,
      new Writings(posts, new MemoryFixedItemRecords()),
      new PrismaDeliveryRepository(database)
    )

    expect((await reports.of(ANN, botId, runId))?.posts.map(({ blocks }) => blocks?.length)).toEqual([1, 1])
    expect((await reports.of(ANN, botId, runId, false))?.posts.map(({ blocks }) => blocks)).toEqual([
      undefined,
      undefined
    ])
    await reviews.discard(ANN, botId, runId)
    expect((await reports.of(ANN, botId, runId))?.posts.map(({ blocks }) => blocks)).toEqual([undefined, undefined])
  })

  it('has the maintenance job expire the posts whose time is up, and only that job', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const noOldNotifications = { deleteOld: () => Promise.resolve(0) } as never
    const noSignUps = { run: () => Promise.resolve() }
    const noMaintenance = { settle: () => Promise.resolve() } as never
    await new PublishingStageConsumer(
      queue,
      stage,
      'default',
      ONE_JOB_A_STAGE,
      noOldNotifications,
      noSignUps,
      noSignUps,
      { prune: () => Promise.resolve(0) },
      noMaintenance
    ).onApplicationBootstrap()
    later(25 * HOUR)

    await queue.send(
      maintenanceQueue,
      { task: MAINTENANCE_TASK.ExpireReviews },
      { id: `expire-${String(now.getTime())}` }
    )
    await queue.runPending()

    expect(await run(runId)).toMatchObject({ state: RUN_STATE.Expired })
    expect(await stage.settleReviews()).toBe(0)
  })

  it('tells a run’s answer who decided and when, once decided by a press', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    await reviews.publish(ANN, botId, runId, { edits: [] })

    const found = await runs.find(runId)

    expect(found && runAnswerOf(found).review).toEqual({
      state: 'published',
      expiresAt: new Date(now.getTime() + 24 * HOUR).toISOString(),
      waitHours: 24,
      atEnd: 'drop',
      freeItems: false,
      itemsFreed: false,
      byWait: false,
      edited: false,
      decidedAt: now.toISOString(),
      decidedBy: ANN.id
    })
  })

  it('answers a post decided in the instant between its check and its decision as one that was decided', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const lost = Object.assign(Object.create(runs) as Runs, { decideReview: () => Promise.resolve(null) })
    const racing = new PostReviews(lost, bots, new Writings(posts, new MemoryFixedItemRecords()), clock)

    expect(
      await racing.publish(ANN, botId, runId, {
        edits: [{ destinationId: 'live', blocks: lines('<b>Новини live</b>', 'Перша') }]
      })
    ).toEqual({
      ok: false,
      error: { kind: REVIEW_FAILURE.Decided }
    })
    expect(await racing.discard(ANN, botId, runId)).toEqual({ ok: false, error: { kind: REVIEW_FAILURE.Decided } })
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting })
  })

  it('finds no live channel when the bot’s settings cannot be read', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    const unread = Object.assign(Object.create(bots) as Bots, { newestOf: () => Promise.resolve(null) })
    const reading = new PostReviews(runs, unread, new Writings(posts, new MemoryFixedItemRecords()), clock)

    expect(await reading.publish(ANN, botId, runId, { edits: [] })).toEqual({
      ok: false,
      error: { kind: REVIEW_FAILURE.NoLiveChannel }
    })
  })

  it('answers a discard of a decided post through the controller as a conflict, and shows a quote block of a waiting post', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)
    await posts.save({
      runId,
      destinationId: 'live',
      botId,
      blocks: [{ kind: PostBlockKind.Quote, heading: '<b>Економіка</b>', lines: ['Перша'] }],
      createdAt: now
    })
    const reports = new RunReports(
      runs,
      bots,
      new Writings(posts, new MemoryFixedItemRecords()),
      new PrismaDeliveryRepository(database)
    )

    expect((await reports.of(ANN, botId, runId))?.posts.flatMap(({ blocks }) => blocks ?? [])).toContainEqual({
      kind: 'quote',
      heading: '<b>Економіка</b>',
      lines: ['Перша']
    })
    await reviews.discard(ANN, botId, runId)
    await expect(new PostReviewsController(reviews).discard(ANN_USER, botId, runId)).rejects.toMatchObject({
      status: 409
    })
  })

  it('tells the user that the post waits, once, with until when and the way to it, and none of its text', async () => {
    const botId = await botOf(true)
    notifier.told.length = 0

    const runId = await writtenRun(botId)

    expect(notifier.told).toEqual([
      {
        userId: ANN.id,
        kind: 'post.awaits_review',
        params: {
          botId,
          runId,
          botName: expect.any(String) as unknown,
          until: new Date(now.getTime() + 24 * HOUR).toISOString(),
          waitHours: '24'
        },
        key: `post.awaits_review:${runId}`
      }
    ])
    expect(JSON.stringify(notifier.told)).not.toContain('Новини')
  })

  it('tells nothing of a post that is published as it is written', async () => {
    const botId = await botOf(false)
    notifier.told.length = 0

    await writtenRun(botId, ['live', 'test'], null)

    expect(notifier.told.map(({ kind }) => kind)).not.toContain('post.awaits_review')
  })

  it('previews the messages of each channel with the text left so far, changing nothing, and refuses what a publish refuses', async () => {
    const botId = await botOf(true)
    const runId = await writtenRun(botId)

    const shown = await reviews.preview(ANN, botId, runId, {
      edits: [{ destinationId: 'live', blocks: lines('<b>Мої новини</b>', 'Перша') }]
    })

    expect(shown).toEqual({
      ok: true,
      value: {
        posts: [
          { destinationId: 'live', messages: [{ kind: 'text', body: '<b>Мої новини</b>\nПерша' }] },
          { destinationId: 'test', messages: [{ kind: 'text', body: '<b>Новини test</b>\nПерша' }] }
        ]
      }
    })
    expect(
      await reviews.preview(ANN, botId, runId, { edits: [{ destinationId: 'live', blocks: lines('a < b') }] })
    ).toMatchObject({
      ok: false,
      error: { kind: REVIEW_FAILURE.EditRefused, destinationId: 'live' }
    })
    expect(await reviews.preview({ ...ANN, id: BEN }, botId, runId, { edits: [] })).toEqual({
      ok: false,
      error: { kind: REVIEW_FAILURE.NotFound }
    })
    expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting })
    expect(telegram.calls).toEqual([])
    await reviews.discard(ANN, botId, runId)
    expect(await reviews.preview(ANN, botId, runId, { edits: [] })).toMatchObject({ ok: false })
    await expect(
      new PostReviewsController(reviews).preview(ANN_USER, botId, runId, { edits: [] })
    ).rejects.toMatchObject({
      status: 409
    })
  })

  it('names the bot at the head of a digest post, in the preview and in the report', async () => {
    const digest = { ...main, id: 'digest', network: NETWORK.Digest, channel: DIGEST_CHANNEL, mode: 'live' as const }
    const botId = await botOf(true, [digest])
    const runId = await writtenRun(botId, ['digest'])
    const reports = new RunReports(
      runs,
      bots,
      new Writings(posts, new MemoryFixedItemRecords()),
      new PrismaDeliveryRepository(database)
    )

    const shown = await reviews.preview(ANN, botId, runId, { edits: [] })
    const report = await reports.of(ANN, botId, runId)

    const body = (await bots.nameOf(ANN.id, botId)) ?? ''
    expect(shown.ok && shown.value.posts[0]?.messages[0]?.body).toBe(`<b>${body}</b>\n\n<b>Новини digest</b>\nПерша`)
    expect(report?.posts[0]?.messages[0]?.body).toBe(`<b>${body}</b>\n\n<b>Новини digest</b>\nПерша`)
  })

  describe('the rules of the wait (task 24.4)', () => {
    const rules = (change: Partial<ReviewRules>): ReviewRules => ({ ...DEFAULT_REVIEW_RULES, ...change })
    const told = (kind: string): unknown[] => notifier.told.filter((notice) => notice.kind === kind)
    /** A story the run took, as the writing stage stores it. */
    const takeItem = async (botId: string, runId: string, link: string): Promise<void> => {
      await database.item.create({
        data: {
          id: newId(),
          botId,
          runId,
          title: link,
          link,
          normalizedLink: link,
          source: 'src',
          summary: 's',
          publishedAt: now,
          foundBy: [],
          topicId: 't',
          importance: 1,
          createdAt: now
        }
      })
    }
    const freedItems = async (runId: string): Promise<number> =>
      database.item.count({ where: { runId, freedAt: { not: null } } })

    it('keeps the waiting time of the bot with the post, from an hour on, and ends the wait when that time is up', async () => {
      const botId = await botOf(true, TWO_CHANNELS, rules({ waitHours: 3 }))
      const runId = await writtenRun(botId, ['live', 'test'], RUN_STATE.AwaitingReview, rules({ waitHours: 3 }))

      expect(await review(runId)).toMatchObject({ expiresAt: new Date(now.getTime() + 3 * HOUR) })
      expect(await database.runReview.findUniqueOrThrow({ where: { runId } })).toMatchObject({
        waitHours: 3,
        atEnd: 'drop',
        freeItems: false
      })
      later(3 * HOUR - 1)
      await stage.settleReviews()
      expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting })
      later(1)
      await stage.settleReviews()
      expect(await run(runId)).toMatchObject({ state: RUN_STATE.Expired })
    })

    it('holds a post that was written under a day to that day, whatever the bot says now', async () => {
      const botId = await botOf(true)
      const runId = await writtenRun(botId, ['live', 'test'], RUN_STATE.AwaitingReview, rules({ waitHours: 24 }))
      await bots.update(ANN, botId, {
        name: 'Changed',
        version: 1,
        configuration: {
          ...ownerConfiguration,
          reviewBeforePublishing: true,
          reviewRules: rules({ waitHours: 1 }),
          destinations: TWO_CHANNELS
        }
      })

      later(2 * HOUR)
      await stage.settleReviews()

      expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Waiting })
      expect(await database.runReview.findUniqueOrThrow({ where: { runId } })).toMatchObject({ waitHours: 24 })
    })

    it('lets a post with no expiry wait for ever, until its user publishes or discards it', async () => {
      const noExpiry = rules({ noExpiry: true, waitHours: 2 })
      const botId = await botOf(true, TWO_CHANNELS, noExpiry)
      const runId = await writtenRun(botId, ['live', 'test'], RUN_STATE.AwaitingReview, noExpiry)
      expect(await review(runId)).toMatchObject({ expiresAt: null })

      later(400 * 24 * HOUR)
      await stage.settleReviews()
      expect(await run(runId)).toMatchObject({ state: RUN_STATE.AwaitingReview })

      const published = await reviews.publish(ANN, botId, runId, { edits: [] })
      expect(published.ok).toBe(true)
      await publishJob(runId)
      expect(await run(runId)).toMatchObject({ state: RUN_STATE.Published })
    })

    it('reminds the user of a post with no expiry once, when the bot’s waiting time has gone by, and not of a decided one', async () => {
      const noExpiry = rules({ noExpiry: true, waitHours: 5 })
      const botId = await botOf(true, TWO_CHANNELS, noExpiry)
      const waiting = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, noExpiry)
      const decided = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, noExpiry)
      await reviews.discard(ANN, botId, decided)
      notifier.told.length = 0

      later(5 * HOUR - 1)
      await stage.settleReviews()
      expect(told('post.awaits_review')).toEqual([])
      later(1)
      await stage.settleReviews()
      await stage.settleReviews()
      later(30 * HOUR)
      await stage.settleReviews()

      expect(told('post.awaits_review')).toEqual([
        expect.objectContaining({
          userId: ANN.id,
          key: `post.awaits_review:${waiting}:reminder`,
          params: expect.objectContaining({ runId: waiting, reminder: 'true' }) as unknown
        })
      ])
      expect(await database.runReview.findUniqueOrThrow({ where: { runId: waiting } })).toMatchObject({
        remindedAt: expect.any(Date) as unknown
      })
    })

    it('claims a reminder once even when two passes run at the same moment', async () => {
      const noExpiry = rules({ noExpiry: true, waitHours: 1 })
      const botId = await botOf(true, TWO_CHANNELS, noExpiry)
      await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, noExpiry)
      notifier.told.length = 0

      later(HOUR)
      const claimed = await Promise.all([runs.remindReviews(100), runs.remindReviews(100)])

      expect(claimed[0] + claimed[1]).toBeGreaterThanOrEqual(1)
      expect(told('post.awaits_review')).toHaveLength(claimed[0] + claimed[1])
      expect(new Set(told('post.awaits_review').map((notice) => (notice as { key: string }).key)).size).toBe(
        claimed[0] + claimed[1]
      )
    })

    it('publishes a post by itself at the end of its wait to the channels live then, as the run of the wait and not of a person', async () => {
      const publish = rules({ waitHours: 4, atEnd: 'publish' })
      const botId = await botOf(true, [channel('live', '@news_one'), channel('test', '@news_two', 'test')], publish)
      const runId = await writtenRun(botId, ['live', 'test'], RUN_STATE.AwaitingReview, publish)

      later(4 * HOUR)
      expect(await stage.settleReviews()).toBeGreaterThanOrEqual(1)
      expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Published, decidedBy: null, edited: false })
      expect(await run(runId)).toMatchObject({ state: RUN_STATE.Writing })
      expect(queue.sent.some(({ payload }) => (payload as { runId?: string }).runId === runId)).toBe(true)
      await publishJob(runId)

      expect(await run(runId)).toMatchObject({ state: RUN_STATE.Published })
      expect(texts()).toEqual([[LIVE_TOKEN, '@news_one', '<b>Новини live</b>\nПерша']])
      const found = await runs.find(runId)
      expect(found && runAnswerOf(found).review).toMatchObject({ state: 'published', byWait: true, atEnd: 'publish' })
      expect(found && runAnswerOf(found).review?.decidedBy).toBeUndefined()
      // A press after it, and a second pass, change nothing: the post went out once
      expect(await reviews.publish(ANN, botId, runId, { edits: [] })).toEqual({
        ok: false,
        error: { kind: REVIEW_FAILURE.Decided }
      })
      await stage.settleReviews()
      expect(texts()).toHaveLength(1)
    })

    it('never publishes twice when a person’s Publish and the end of the wait meet: whichever decides first stands', async () => {
      const publish = rules({ waitHours: 4, atEnd: 'publish' })
      const botId = await botOf(true, TWO_CHANNELS, publish)
      const first = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, publish)
      const second = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, publish)

      // A person decides the first just before its time; the end of the wait finds it decided
      later(4 * HOUR - 1)
      expect((await reviews.publish(ANN, botId, first, { edits: [] })).ok).toBe(true)
      later(1)
      await Promise.all([
        stage.settleReviews(),
        reviews.publish(ANN, botId, second, { edits: [] }),
        reviews.discard(ANN, botId, second)
      ])
      queue.sent.length = 0
      await stage.settleReviews()

      expect(await review(first)).toMatchObject({ state: REVIEW_STATE.Published, decidedBy: ANN.id })
      const states = await review(second)
      // The second's press came after its time was up, so the end of the wait decided it; one decision, whatever the order
      expect(states).toMatchObject({ state: REVIEW_STATE.Published, decidedBy: null })
      expect(queue.sent).toEqual([])
    })

    it('drops a post whose rules say publish when no channel is live at its end, and keeps its items', async () => {
      const publish = rules({ waitHours: 2, atEnd: 'publish' })
      const botId = await botOf(true, TWO_CHANNELS, publish)
      const runId = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, publish)
      await takeItem(botId, runId, 'https://example.com/a')
      await bots.update(ANN, botId, {
        name: 'Changed',
        version: 1,
        configuration: {
          ...ownerConfiguration,
          reviewBeforePublishing: true,
          reviewRules: publish,
          destinations: [channel('live', '@news_one', 'off'), channel('test', '@news_two')]
        }
      })

      later(2 * HOUR)
      await stage.settleReviews()

      expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Expired, itemsFreed: false })
      expect(await freedItems(runId)).toBe(0)
      expect(texts()).toEqual([])
    })

    it('keeps the items of a dropped post taken by default, and the window covered', async () => {
      const botId = await botOf(true)
      const runId = await writtenRun(botId)
      await takeItem(botId, runId, 'https://example.com/kept')

      later(24 * HOUR)
      await stage.settleReviews()

      expect(await freedItems(runId)).toBe(0)
      expect(await review(runId)).toMatchObject({ itemsFreed: false })
      const other = await runs.runNow(ANN, botId)
      const dropped = await database.run.findUniqueOrThrow({ where: { id: runId } })
      expect(other.ok && other.value.timeWindow?.from).toEqual(dropped.windowTo)
      const store = new PrismaItemStore(database, clock)
      expect([...(await store.forRun(botId, newId()).storedLinks(['https://example.com/kept']))]).toEqual([
        'https://example.com/kept'
      ])
    })

    it('frees the items of a post dropped at the end of its wait: a later run takes them again, and the dropped post is never published', async () => {
      const free = rules({ waitHours: 6, freeItems: true })
      const botId = await botOf(true, TWO_CHANNELS, free)
      const runId = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, free)
      await takeItem(botId, runId, 'https://example.com/freed')
      await takeItem(botId, runId, 'https://example.com/freed-too')

      later(6 * HOUR)
      await stage.settleReviews()

      expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Expired, itemsFreed: true })
      expect(await freedItems(runId)).toBe(2)
      const store = new PrismaItemStore(database, clock)
      expect(await store.forRun(botId, newId()).storedLinks(['https://example.com/freed'])).toEqual(new Set())
      // Its window is not covered: the next run looks back over it
      const next = await runs.runNow(ANN, botId)
      const dropped = await database.run.findUniqueOrThrow({ where: { id: runId } })
      expect(next.ok && next.value.timeWindow && next.value.timeWindow.from < (dropped.windowTo ?? now)).toBe(true)
      // The dropped post cannot go out afterwards, by a press or a pass
      expect(await reviews.publish(ANN, botId, runId, { edits: [] })).toEqual({
        ok: false,
        error: { kind: REVIEW_FAILURE.Decided }
      })
      await stage.settleReviews()
      expect(texts()).toEqual([])
      expect(await freedItems(runId)).toBe(2)
    })

    it('frees the items of a post its user discards, by the same rules', async () => {
      const free = rules({ freeItems: true })
      const botId = await botOf(true, TWO_CHANNELS, free)
      const runId = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, free)
      await takeItem(botId, runId, 'https://example.com/discarded')

      const discarded = await reviews.discard(ANN, botId, runId)

      expect(discarded.ok).toBe(true)
      expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Discarded, itemsFreed: true })
      expect(await freedItems(runId)).toBe(1)
    })

    it('frees nothing of a post that is published, whatever the bot said', async () => {
      const free = rules({ freeItems: true })
      const botId = await botOf(true, TWO_CHANNELS, free)
      const runId = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, free)
      await takeItem(botId, runId, 'https://example.com/out')

      await reviews.publish(ANN, botId, runId, { edits: [] })
      later(48 * HOUR)
      await stage.settleReviews()

      expect(await review(runId)).toMatchObject({ state: REVIEW_STATE.Published, itemsFreed: false })
      expect(await freedItems(runId)).toBe(0)
    })

    it('says in the notice of a post with no expiry that it has no end, and has no until', async () => {
      const noExpiry = rules({ noExpiry: true })
      const botId = await botOf(true, TWO_CHANNELS, noExpiry)
      notifier.told.length = 0

      const runId = await writtenRun(botId, ['live'], RUN_STATE.AwaitingReview, noExpiry)

      expect(told('post.awaits_review')).toEqual([
        expect.objectContaining({
          key: `post.awaits_review:${runId}`,
          params: { botId, runId, botName: expect.any(String) as unknown }
        })
      ])
    })
  })
})
