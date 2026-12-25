import { noFollower } from '../support/no-follower.js'
import { NETWORK, PUBLISHING_ACTION, type BotConfiguration } from '@quaerentor/contracts'
import { PostBlockKind, RUN_TRIGGER, STAGE } from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots, tokenPlace } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { PublishingStage } from '../../src/publishing/application/publishing-stage.js'
import { digestOutletOf } from '../../src/publishing/infrastructure/digest-outlet.js'
import { PrismaDeliveryRepository } from '../../src/publishing/infrastructure/prisma-delivery-repository.js'
import { PrismaRunEraser } from '../../src/publishing/infrastructure/prisma-run-eraser.js'
import { TelegramPublisher } from '../../src/publishing/infrastructure/telegram-publisher.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { RUN_FAILURE, Runs } from '../../src/runs/index.js'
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
import { MemoryFixedItemRecords } from '../support/writing/fakes/memory-fixed-item-records.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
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
  mode: BotConfiguration['destinations'][number]['mode']
): BotConfiguration['destinations'][number] => ({
  ...main,
  id,
  channel: address,
  network: NETWORK.Telegram,
  mode
})

/** The modes of a bot's channels (task 21.14) against a real store and the stub of Telegram. */
describe('the modes of a bot’s channels', () => {
  const telegram = new TelegramStub()
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let stage: PublishingStage
  let posts: PrismaWrittenPostRepository
  let bots: Bots
  let botIds: string[]
  let nextBot = 0
  let perDay = 50

  const botOf = async (destinations: BotConfiguration['destinations']): Promise<string> => {
    const id = botIds[nextBot++] ?? ''
    await bots.create(ANN, { name: `Bot ${id.slice(-2)}`, configuration: { ...ownerConfiguration, destinations } })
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

  /** Switches a destination of the bot, as the page does: a new version of the configuration. */
  async function switchTo(botId: string, destinationId: string, mode: 'live' | 'test' | 'off'): Promise<void> {
    const bot = await bots.read(ANN, botId)
    if (!bot.ok) throw new Error('the bot exists')
    const { configuration, version } = bot.value
    const destinations = configuration.destinations.map((one) => (one.id === destinationId ? { ...one, mode } : one))
    const saved = await bots.update(ANN, botId, { version, configuration: { ...configuration, destinations } })
    if (!saved.ok) throw new Error('the bot is saved')
  }

  /** A run through its search and writing, with a post for each of `destinationIds`. */
  async function writtenRun(runId: string, botId: string, destinationIds: readonly string[]): Promise<string> {
    for (const step of [STAGE.Search, STAGE.Writing] as const) {
      await runs.begin(runId, step)
      await runs.complete(runId, step)
    }
    for (const destinationId of destinationIds) {
      await posts.save({
        runId,
        destinationId,
        botId,
        blocks: [{ kind: PostBlockKind.Lines, lines: ['Перша'] }],
        createdAt: now
      })
    }
    return runId
  }

  const idOf = async (result: ReturnType<Runs['runNow']>): Promise<string> => {
    const started = await result
    if (!started.ok) throw new Error(`the run did not start: ${started.error}`)
    return started.value.id
  }

  const chats = (): unknown[] => telegram.calls.map(({ token, body }) => [token, body['chat_id']])
  const stateOf = async (runId: string): Promise<string> =>
    (await database.run.findUniqueOrThrow({ where: { id: runId } })).state

  beforeAll(async () => {
    await telegram.start()
    const test = await createTestDatabase('channel_modes')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    botIds = [1, 2, 3, 4, 5, 6, 7].map((n) => `00000000-0000-4000-8000-0000000000c${String(n)}`)
    const queue = new InMemoryJobQueue()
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
      { runsPer24Hours: () => Promise.resolve(perDay) },
      new RecordingNotifier()
    )
    posts = new PrismaWrittenPostRepository(database)
    stage = new PublishingStage(
      runs,
      bots,
      new BotSecrets(new PrismaDestinationTokenRepository(database), new MemoryRequestSecrets(), new FakeCipher()),
      new Writings(posts, new MemoryFixedItemRecords()),
      new PrismaDeliveryRepository(database),
      new TelegramPublisher(telegram.url),
      queue,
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
    telegram.calls.length = 0
    later(2 * HOUR)
  })

  it('starts no scheduled run and no run now of a bot with no live channel, and records none', async () => {
    const botId = await botOf([channel('live', '@news_one', 'off'), channel('test', '@news_two', 'test')])

    const now1 = await runs.runNow(ANN, botId)
    await runs.startScheduled(botId)

    expect(now1).toEqual({ ok: false, error: RUN_FAILURE.NoLiveChannel })
    expect(await database.run.count({ where: { botId } })).toBe(0)
    await switchTo(botId, 'test', 'live')
    expect((await runs.runNow(ANN, botId)).ok).toBe(true)
  })

  it('treats a channel stored with no mode as live', async () => {
    const botId = await botOf([channel('live', '@news_one', 'live')])
    await database.botVersion.updateMany({
      where: { botId },
      data: {
        configuration: {
          ...ownerConfiguration,
          destinations: [{ ...channel('live', '@news_one', 'live'), mode: undefined }]
        }
      }
    })

    expect((await runs.runNow(ANN, botId)).ok).toBe(true)
  })

  it('starts a channel test for a test channel as a run that takes nothing and counts among the runs of the day', async () => {
    const botId = await botOf([channel('live', '@news_one', 'live'), channel('test', '@news_two', 'test')])

    const started = await runs.testChannel(ANN, botId, 'test')

    expect(started.ok && started.value).toMatchObject({ trigger: RUN_TRIGGER.ChannelTest, destinationId: 'test' })
    const runId = started.ok ? started.value.id : ''
    await writtenRun(runId, botId, ['test'])
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect(chats()).toEqual([[TEST_TOKEN, '@news_two']])
    expect(await stateOf(runId)).toBe('published')
    perDay = await database.run.count({ where: { userId: ANN.id, state: { not: 'skipped' } } })
    expect(await runs.runNow(ANN, botId)).toEqual({ ok: false, error: RUN_FAILURE.Limit })
    perDay = 50
    // It covered no window: the live run after it looks at the same time
    const next = await runs.runNow(ANN, botId)
    const test = await database.run.findUniqueOrThrow({ where: { id: runId } })
    expect(next.ok && next.value.timeWindow?.from).toEqual(test.windowFrom)
  })

  it('refuses a test post for a channel that is off or that the bot has not', async () => {
    const botId = await botOf([channel('live', '@news_one', 'live'), channel('test', '@news_two', 'off')])

    expect(await runs.testChannel(ANN, botId, 'test')).toEqual({ ok: false, error: RUN_FAILURE.ChannelOff })
    expect(await runs.testChannel(ANN, botId, 'nothing')).toEqual({ ok: false, error: RUN_FAILURE.NotFound })
    expect(await database.run.count({ where: { botId } })).toBe(0)
  })

  it('sends neither a post, nor its rest, nor a resend to a channel switched off while the run was under way', async () => {
    const botId = await botOf([channel('live', '@news_one', 'live'), channel('test', '@news_two', 'live')])
    const runId = await writtenRun(await idOf(runs.runNow(ANN, botId)), botId, ['live', 'test'])
    await switchTo(botId, 'test', 'off')

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(chats()).toEqual([[LIVE_TOKEN, '@news_one']])
    expect(
      await database.delivery.findUnique({ where: { runId_destinationId: { runId, destinationId: 'test' } } })
    ).toBeNull()
    telegram.calls.length = 0
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 0 })
    expect(telegram.calls.filter(({ token }) => token === TEST_TOKEN)).toEqual([])
  })

  it('takes a post down and deletes it past the retention in a channel that is off', async () => {
    const botId = await botOf([channel('live', '@news_one', 'live'), channel('test', '@news_two', 'live')])
    const runId = await writtenRun(await idOf(runs.runNow(ANN, botId)), botId, ['live', 'test'])
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await switchTo(botId, 'test', 'off')
    telegram.calls.length = 0

    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false)

    expect(telegram.calls.map(({ token, method }) => [token, method]).sort()).toEqual(
      [
        [LIVE_TOKEN, 'deleteMessage'],
        [TEST_TOKEN, 'deleteMessage']
      ].sort()
    )
  })
})
