import { noFollower } from '../support/no-follower.js'
import { DIGEST_CHANNEL, NETWORK, PUBLISHING_ACTION } from '@quaerentor/contracts'
import { PostBlockKind, STAGE } from '@quaerentor/kernel'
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
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { createChatRepository } from '../../src/service-bot/index.js'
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
const CHAT = '424242'
const SERVICE_TOKEN = '999999999:AAserviceBotToken0000000000000000000'
const CHANNEL_TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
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
const digest = { ...main, id: 'digest', network: NETWORK.Digest, channel: DIGEST_CHANNEL }
const channel = { ...main, id: 'main' }

/** The personal digest (task 21.13) against the stub of Telegram and a real store. */
describe('the publishing of a digest', () => {
  const telegram = new TelegramStub()
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let stage: PublishingStage
  let posts: PrismaWrittenPostRepository
  let bots: Bots
  let botIds: string[]
  let nextBot = 0
  let allowed = true

  const botOf = async (name: string, destinations: (typeof digest | typeof channel)[]): Promise<string> => {
    const id = botIds[nextBot++] ?? ''
    const retention = { enabled: true, days: 1 }
    await bots.create(ANN, { name, configuration: { ...ownerConfiguration, destinations, retention } })
    return id
  }

  /** A scheduled run of the bot whose writing ended with a post for each destination. */
  async function writtenRun(botId: string, destinationIds: readonly string[]): Promise<string> {
    const started = await runs.runNow(ANN, botId)
    const runId = started.ok ? started.value.id : ''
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

  const join = (): Promise<void> =>
    createChatRepository(database).join({ userId: ANN.id, chatId: CHAT, name: 'ann', joinedAt: now })

  const calls = (): [string, string, unknown][] =>
    telegram.calls.map(({ token, method, body }) => [token, method, body['chat_id']])

  const deliveryOf = (
    runId: string,
    destinationId = 'digest'
  ): Promise<Awaited<ReturnType<Database['delivery']['findUniqueOrThrow']>>> =>
    database.delivery.findUniqueOrThrow({ where: { runId_destinationId: { runId, destinationId } } })

  const stateOf = async (runId: string): Promise<string> =>
    (await database.run.findUniqueOrThrow({ where: { id: runId } })).state

  beforeAll(async () => {
    await telegram.start()
    const test = await createTestDatabase('publishing_digest')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    botIds = [1, 2, 3, 4, 5, 6].map((n) => `00000000-0000-4000-8000-0000000000b${String(n)}`)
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
      largeLimits({ runsPer24Hours: 50 }),
      new RecordingNotifier()
    )
    posts = new PrismaWrittenPostRepository(database)
    const tokens = new PrismaDestinationTokenRepository(database)
    stage = new PublishingStage(
      runs,
      bots,
      new BotSecrets(tokens, new MemoryRequestSecrets(), new FakeCipher()),
      new Writings(posts, new MemoryFixedItemRecords()),
      new PrismaDeliveryRepository(database),
      new TelegramPublisher(telegram.url),
      queue,
      clock,
      createLogger({ service: 'runner', level: 'silent' }),
      new PrismaRunEraser(database),
      new RecordingNotifier(),
      new FakeRewriter(() => Promise.resolve(1)),
      digestOutletOf(database, SERVICE_TOKEN, { digestAllowed: () => Promise.resolve(allowed) }),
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

  it('sends a run to the joined chat by the service’s bot, with the name of the bot, beside its channel', async () => {
    await join()
    const botId = await botOf('Morning <news>', [channel, digest])
    const record = new FakeCipher().encrypt(CHANNEL_TOKEN, tokenPlace(botId, 'main'))
    await new PrismaDestinationTokenRepository(database).save({
      botId,
      destinationId: 'main',
      record,
      hint: '…Dsaw',
      keyId: 'k',
      at: now
    })
    const runId = await writtenRun(botId, ['main', 'digest'])

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(calls().sort()).toEqual(
      [
        [CHANNEL_TOKEN, 'sendMessage', '@owner_channel'],
        [SERVICE_TOKEN, 'sendMessage', CHAT]
      ].sort()
    )
    expect(telegram.calls.find(({ token }) => token === SERVICE_TOKEN)?.body['text']).toMatch(
      /^<b>Morning &lt;news&gt;<\/b>\n\nПерша$/
    )
    expect(await deliveryOf(runId)).toMatchObject({ chat: DIGEST_CHANNEL, privateChat: CHAT, state: 'delivered' })
    expect(await stateOf(runId)).toBe('published')
  })

  it('writes the posts of two bots to one chat, waits out a limit of Telegram, and fails neither', async () => {
    await join()
    const first = await writtenRun(await botOf('One', [digest]), ['digest'])
    const second = await writtenRun(await botOf('Two', [digest]), ['digest'])
    telegram.queue({
      status: 429,
      body: { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 120 } }
    })

    await stage.handle(first, PUBLISHING_ACTION.Publish, false)
    await stage.handle(second, PUBLISHING_ACTION.Publish, false)
    expect(await stateOf(first)).toBe('publishing')
    expect((await deliveryOf(first)).state).toBe('failed')
    await stage.handle(first, PUBLISHING_ACTION.SendRest, false, { later: 0 })

    expect(telegram.calls.map(({ body }) => body['chat_id'])).toEqual([CHAT, CHAT, CHAT])
    expect(await stateOf(first)).toBe('published')
    expect(await deliveryOf(first)).toMatchObject({ state: 'delivered', error: null })
  })

  it('sends nothing to a chat that left, takes one that blocked the bot out, and sends again once joined', async () => {
    const botId = botIds[1] ?? ''
    await join()
    telegram.queue({
      status: 403,
      body: { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }
    })
    const blocked = await writtenRun(botId, ['digest'])
    await stage.handle(blocked, PUBLISHING_ACTION.Publish, false)
    expect(await createChatRepository(database).chatOfUser(ANN.id)).toBeNull()
    expect(await stateOf(blocked)).toBe('not_delivered')

    telegram.calls.length = 0
    later(HOUR)
    const left = await writtenRun(botId, ['digest'])
    await stage.handle(left, PUBLISHING_ACTION.Publish, false)
    expect(telegram.calls).toEqual([])
    expect((await deliveryOf(left)).error).toBe('no private chat is joined')

    await join()
    later(HOUR)
    const back = await writtenRun(botId, ['digest'])
    await stage.handle(back, PUBLISHING_ACTION.Publish, false)
    expect(await stateOf(back)).toBe('published')
  })

  it('sends nothing of a digest whose topics are refused, and keeps the channel beside it going', async () => {
    await join()
    const botId = await botOf('Refused', [channel, digest])
    const record = new FakeCipher().encrypt(CHANNEL_TOKEN, tokenPlace(botId, 'main'))
    await new PrismaDestinationTokenRepository(database).save({
      botId,
      destinationId: 'main',
      record,
      hint: '…Dsaw',
      keyId: 'k',
      at: now
    })
    const runId = await writtenRun(botId, ['main', 'digest'])
    allowed = false

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    allowed = true

    expect(calls()).toEqual([[CHANNEL_TOKEN, 'sendMessage', '@owner_channel']])
    expect((await deliveryOf(runId)).error).toBe('its topics are not served by the service’s Telegram bot')
    expect(await stateOf(runId)).toBe('published')
  })

  it('takes a digest down within 48 hours only, keeps it past the retention and clears it all the same', async () => {
    await join()
    const botId = botIds[1] ?? ''
    const fresh = await writtenRun(botId, ['digest'])
    await stage.handle(fresh, PUBLISHING_ACTION.Publish, false)
    telegram.calls.length = 0
    await stage.handle(fresh, PUBLISHING_ACTION.TakeDown, false)
    expect(calls()).toEqual([[SERVICE_TOKEN, 'deleteMessage', CHAT]])
    expect((await deliveryOf(fresh)).state).toBe('deleted')

    later(HOUR)
    const old = await writtenRun(botId, ['digest'])
    await stage.handle(old, PUBLISHING_ACTION.Publish, false)
    telegram.calls.length = 0
    later(49 * HOUR)
    await stage.deleteExpired()
    await stage.handle(old, PUBLISHING_ACTION.TakeDown, false)
    expect(telegram.calls.filter(({ token }) => token === SERVICE_TOKEN)).toEqual([])
    expect(await deliveryOf(old)).toMatchObject({
      state: 'delivered',
      error: 'Telegram lets a message of a private chat be deleted for 48 hours only'
    })
    await stage.handle(old, PUBLISHING_ACTION.Clear, false, { askedBy: ANN.id })
    expect(telegram.calls.filter(({ token }) => token === SERVICE_TOKEN)).toEqual([])
    expect(await database.delivery.findMany({ where: { runId: old } })).toEqual([])
  })
})
