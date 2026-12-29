import { noFollower } from '../support/no-follower.js'
import { DIGEST_CHANNEL, NETWORK, PUBLISHING_ACTION } from '@quaerentor/contracts'
import { PassingFailure, PostBlockKind, RUN_TRIGGER, STAGE } from '@quaerentor/kernel'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/index.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import type { NetworkPublisher } from '../../src/publishing/application/network-publisher.js'
import { PublishingStage } from '../../src/publishing/application/publishing-stage.js'
import { RunReports } from '../../src/publishing/application/run-reports.js'
import { digestOutletOf } from '../../src/publishing/infrastructure/digest-outlet.js'
import { PrismaDeliveryRepository } from '../../src/publishing/infrastructure/prisma-delivery-repository.js'
import { PrismaReaderDeliveryRepository } from '../../src/publishing/infrastructure/prisma-reader-delivery-repository.js'
import { PrismaRunEraser } from '../../src/publishing/infrastructure/prisma-run-eraser.js'
import { TelegramPublisher } from '../../src/publishing/infrastructure/telegram-publisher.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createReaderFeed } from '../../src/readers/index.js'
import { RUN_FAILURE, Runs } from '../../src/runs/index.js'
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
const BEA = '00000000-0000-4000-8000-00000000000b'
const OWN_CHAT = '424242'
const SERVICE_TOKEN = '999999999:AAserviceBotToken0000000000000000000'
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
const OK = { status: 200, body: { ok: true, result: { message_id: 7 } } }
const BLOCKED = {
  status: 403,
  body: { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }
}
const LIMITED = {
  status: 429,
  body: { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 120 } }
}
const GONE = { status: 400, body: { ok: false, error_code: 400, description: 'Bad Request: chat not found' } }

/** A reader's Telegram id, from 6001. */
const readerId = (n: number): string => String(6000 + n)

/** The sending of a bot's post to its readers (task 27.2) against the stub of Telegram, a real store and the real rule of who may have readers. */
describe('the publishing to the readers of a bot', () => {
  const telegram = new TelegramStub()
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let stage: PublishingStage
  let reports: RunReports
  let posts: PrismaWrittenPostRepository
  let bots: Bots
  let nextBot = 0
  let botIds: string[]
  let network: NetworkPublisher
  let calledUntilStopped = Number.POSITIVE_INFINITY
  let sent = 0

  const botOf = async (mode: 'live' | 'off' | 'test' = 'live', owner = ANN): Promise<string> => {
    const id = botIds[nextBot++] ?? ''
    await bots.create(owner, {
      name: 'Morning <news>',
      configuration: {
        ...ownerConfiguration,
        destinations: [{ ...digest, mode }],
        retention: { enabled: true, days: 1 }
      }
    })
    return id
  }

  const addReaders = async (botId: string, count: number, from = 1): Promise<string[]> => {
    const added: string[] = []
    for (let n = from; n < from + count; n += 1) {
      const id = readerId(n)
      await database.telegramReader.upsert({
        where: { telegramId: BigInt(id) },
        create: {
          telegramId: BigInt(id),
          name: `Reader ${String(n)}`,
          language: 'uk',
          state: 'active',
          stateAt: now,
          joinedAt: now
        },
        update: { state: 'active' }
      })
      await database.readerBot.create({ data: { telegramId: BigInt(id), botId, addedAt: now } })
      added.push(id)
    }
    return added
  }

  /** The owner's own Telegram account as a reader of the bot, by an invitation. */
  const ownerAsReader = async (botId: string): Promise<void> => {
    await database.telegramReader.upsert({
      where: { telegramId: BigInt(OWN_CHAT) },
      create: {
        telegramId: BigInt(OWN_CHAT),
        name: 'ann',
        language: 'uk',
        state: 'active',
        stateAt: now,
        joinedAt: now
      },
      update: { state: 'active' }
    })
    await database.readerBot.create({ data: { telegramId: BigInt(OWN_CHAT), botId, addedAt: now } })
  }

  /** A run of the bot whose writing ended with a post for the digest. */
  async function writtenRun(
    botId: string,
    trigger: string = RUN_TRIGGER.Manual,
    destinationId?: string
  ): Promise<string> {
    // A test post is pressed for the digest, which is a test; any other run is a run now
    const started =
      destinationId === undefined ? await runs.runNow(ANN, botId) : await runs.testChannel(ANN, botId, 'digest')
    const runId = started.ok ? started.value.id : ''
    if (!started.ok) throw new Error(`the run was refused: ${started.error}`)
    for (const step of [STAGE.Search, STAGE.Writing] as const) {
      await runs.begin(runId, step)
      await runs.complete(runId, step)
    }
    await database.run.update({
      where: { id: runId },
      data: { trigger, ...(destinationId !== undefined && { destinationId }) }
    })
    await posts.save({
      runId,
      destinationId: 'digest',
      botId,
      blocks: [{ kind: PostBlockKind.Lines, lines: ['Перша'] }],
      createdAt: now
    })
    return runId
  }

  const join = (): Promise<void> =>
    createChatRepository(database).join({ userId: ANN.id, chatId: OWN_CHAT, name: 'ann', joinedAt: now })

  const chats = (): string[] => telegram.calls.map(({ body }) => String(body['chat_id']))
  const sentTo = (method = 'sendMessage'): string[] =>
    telegram.calls.filter((call) => call.method === method).map(({ body }) => String(body['chat_id']))
  const stateOf = async (runId: string): Promise<string> =>
    (await database.run.findUniqueOrThrow({ where: { id: runId } })).state
  const readerState = async (id: string): Promise<string> =>
    (await database.telegramReader.findUniqueOrThrow({ where: { telegramId: BigInt(id) } })).state
  const rowOf = (
    runId: string,
    id: string
  ): Promise<Awaited<ReturnType<Database['readerDelivery']['findUniqueOrThrow']>>> =>
    database.readerDelivery.findUniqueOrThrow({ where: { runId_telegramId: { runId, telegramId: BigInt(id) } } })

  beforeAll(async () => {
    await telegram.start()
    const test = await createTestDatabase('publishing_readers')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    await createUser(database, BEA, now)
    botIds = Array.from({ length: 40 }, (_, n) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`)
    const queue = new InMemoryJobQueue()
    let created = 0
    bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(queue),
      clock,
      () => botIds[created++] ?? '',
      largeLimits()
    )
    const feed = createReaderFeed(database, clock)
    runs = new Runs(
      new PrismaRunRepository(database, feed),
      bots,
      queue,
      clock,
      newId,
      { pauseAfterFailures: 3 },
      largeLimits({ runsPer24Hours: 500 }),
      new RecordingNotifier()
    )
    posts = new PrismaWrittenPostRepository(database)
    const writings = new Writings(posts, new MemoryFixedItemRecords())
    const real = new TelegramPublisher(telegram.url)
    // A runner that stops after some sends: the job fails with a passing failure and is delivered again
    network = {
      send: (token, chat, message) => {
        sent += 1
        if (sent > calledUntilStopped) throw new PassingFailure('the runner stopped')
        return real.send(token, chat, message)
      },
      delete: (token, chat, id) => real.delete(token, chat, id)
    }
    const delivery = new PrismaDeliveryRepository(database)
    const readerRows = new PrismaReaderDeliveryRepository(database)
    stage = new PublishingStage(
      runs,
      bots,
      new BotSecrets(new PrismaDestinationTokenRepository(database), new MemoryRequestSecrets(), new FakeCipher()),
      writings,
      delivery,
      { send: (...args) => network.send(...args), delete: (...args) => network.delete(...args) },
      queue,
      clock,
      createLogger({ service: 'runner', level: 'silent' }),
      new PrismaRunEraser(database),
      new RecordingNotifier(),
      new FakeRewriter(() => Promise.resolve(1)),
      digestOutletOf(database, SERVICE_TOKEN, { digestAllowed: () => Promise.resolve(true) }),
      noFollower,
      readerRows,
      feed
    )
    reports = new RunReports(runs, bots, writings, delivery, readerRows)
    // Ann is an admin with the permission for readers, on keys of her own
    await database.userRole.create({ data: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
  })

  afterAll(async () => {
    await telegram.stop()
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    telegram.calls.length = 0
    sent = 0
    calledUntilStopped = Number.POSITIVE_INFINITY
    await createChatRepository(database).leaveOfTelegram(OWN_CHAT)
    later(2 * HOUR)
  })

  it('sends a post once to the owner’s chat and once to each of 50 readers, who all get the same text', async () => {
    await join()
    const botId = await botOf()
    const readers = await addReaders(botId, 50)
    const runId = await writtenRun(botId)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(chats().sort()).toEqual([OWN_CHAT, ...readers].sort())
    expect(new Set(telegram.calls.map(({ token }) => token))).toEqual(new Set([SERVICE_TOKEN]))
    expect(new Set(telegram.calls.map(({ body }) => body['text']))).toEqual(
      new Set(['<b>Morning &lt;news&gt;</b>\n\nПерша'])
    )
    expect(await stateOf(runId)).toBe('published')
    expect(await database.readerDelivery.count({ where: { runId, state: 'delivered' } })).toBe(50)
    // The run's page counts them and names none
    const report = await reports.of(ANN, botId, runId)
    expect(report?.problems.readers).toEqual({ total: 50, reached: 50 })
    expect(JSON.stringify(report)).not.toContain(readers[0] ?? 'none')
  })

  it('leaves a bot with no reader exactly as it was: nothing of the readers is stored', async () => {
    await join()
    const runId = await writtenRun(await botOf())

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(chats()).toEqual([OWN_CHAT])
    expect(await database.readerSending.count({ where: { runId } })).toBe(0)
    expect((await reports.of(ANN, botIds[nextBot - 1] ?? '', runId))?.problems.readers).toBeUndefined()
  })

  it('stops a reader who blocked the bot, and fails neither the run nor the other readers', async () => {
    const botId = await botOf()
    const [first, second, third] = await addReaders(botId, 3)
    telegram.queue(BLOCKED)
    const runId = await writtenRun(botId)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(sentTo().sort()).toEqual([first, second, third].sort())
    expect(await readerState(first ?? '')).toBe('stopped')
    expect(await readerState(second ?? '')).toBe('active')
    expect((await rowOf(runId, first ?? '')).state).toBe('failed')
    expect((await rowOf(runId, second ?? '')).state).toBe('delivered')
    expect(await stateOf(runId)).toBe('published')
    // A stopped reader is not one of the next run's
    telegram.calls.length = 0
    later(HOUR)
    await stage.handle(await writtenRun(botId), PUBLISHING_ACTION.Publish, false)
    expect(sentTo().sort()).toEqual([second, third].sort())
  })

  it('waits out a limit of Telegram in the middle without sending anyone the post twice', async () => {
    const botId = await botOf()
    const readers = await addReaders(botId, 3)
    telegram.queue(OK, LIMITED)
    const runId = await writtenRun(botId)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(await stateOf(runId)).toBe('publishing')
    expect((await rowOf(runId, readers[1] ?? '')).state).toBe('failed')
    expect((await rowOf(runId, readers[2] ?? '')).state).toBe('delivered')
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 0 })

    expect(await stateOf(runId)).toBe('published')
    // The limited one was asked twice, the others once
    expect(sentTo().sort()).toEqual([...readers, readers[1] ?? ''].sort())
    expect(await database.readerDelivery.count({ where: { runId, state: 'delivered' } })).toBe(3)
  })

  it('goes on after a runner stopped half way, and never sends a reader what they have', async () => {
    const botId = await botOf()
    const readers = await addReaders(botId, 5)
    const runId = await writtenRun(botId)
    calledUntilStopped = 2

    await expect(stage.handle(runId, PUBLISHING_ACTION.Publish, false)).rejects.toThrow('the runner stopped')
    expect(await database.readerDelivery.count({ where: { runId, state: 'delivered' } })).toBe(2)
    calledUntilStopped = Number.POSITIVE_INFINITY
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(await stateOf(runId)).toBe('published')
    expect(sentTo().sort()).toEqual(readers.sort())
    expect(await database.readerDelivery.count({ where: { runId, state: 'delivered' } })).toBe(5)
  })

  it('takes the readers of a run when it begins: one who comes later gets the next post, and one who left gets nothing more', async () => {
    const botId = await botOf()
    const [first, second] = await addReaders(botId, 2)
    telegram.queue(LIMITED, LIMITED)
    const runId = await writtenRun(botId)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect(telegram.calls).toHaveLength(2)

    await addReaders(botId, 1, 3)
    await database.telegramReader.update({ where: { telegramId: BigInt(second ?? '') }, data: { state: 'stopped' } })
    telegram.calls.length = 0
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 0 })

    expect(sentTo()).toEqual([first])
    expect(await database.readerDelivery.count({ where: { runId } })).toBe(2)
  })

  it('keeps a failure that is no block to one reader, tries it again at a resend, and sends the others nothing more', async () => {
    const botId = await botOf()
    const readers = await addReaders(botId, 3)
    telegram.queue(OK, GONE)
    const runId = await writtenRun(botId)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect((await rowOf(runId, readers[1] ?? '')).error).toMatch(/chat not found/)
    expect(await readerState(readers[1] ?? '')).toBe('active')

    telegram.calls.length = 0
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: `${runId}-resend` })

    expect(sentTo()).toEqual([readers[1]])
    expect((await rowOf(runId, readers[1] ?? '')).state).toBe('delivered')
  })

  it('sends only to the readers while the owner’s own chat is off, and starts a run for them', async () => {
    await join()
    const withReaders = await botOf('off')
    const alone = await botOf('off')
    const readers = await addReaders(withReaders, 2)

    expect(await runs.runNow(ANN, alone)).toEqual({ ok: false, error: RUN_FAILURE.NoLiveChannel })
    const runId = await writtenRun(withReaders)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(sentTo().sort()).toEqual(readers.sort())
    expect(await stateOf(runId)).toBe('published')
    expect(await database.delivery.count({ where: { runId } })).toBe(0)
  })

  it('gives an owner who is a reader of their own bot each post once, with their chat on, and still with it off', async () => {
    await join()
    const on = await botOf('live')
    await ownerAsReader(on)
    await addReaders(on, 1)
    await stage.handle(await writtenRun(on), PUBLISHING_ACTION.Publish, false)
    expect(sentTo().sort()).toEqual([OWN_CHAT, readerId(1)].sort())

    telegram.calls.length = 0
    later(HOUR)
    const off = await botOf('off')
    await ownerAsReader(off)
    await stage.handle(await writtenRun(off), PUBLISHING_ACTION.Publish, false)
    expect(sentTo()).toEqual([OWN_CHAT])
  })

  it('does not send the owner’s chat a second time when it is switched on after it went out as a reader', async () => {
    await join()
    const botId = await botOf('off')
    await ownerAsReader(botId)
    const [other] = await addReaders(botId, 1)
    // The readers go by their ids: the other one is limited, the owner's own account gets it
    telegram.queue(LIMITED, OK)
    const runId = await writtenRun(botId)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect(sentTo()).toEqual([other, OWN_CHAT])
    expect(await stateOf(runId)).toBe('publishing')

    const stored = await database.botVersion.findFirstOrThrow({ where: { botId } })
    await database.botVersion.update({
      where: { botId_version: { botId, version: stored.version } },
      data: { configuration: { ...ownerConfiguration, destinations: [{ ...digest, mode: 'live' }] } }
    })
    telegram.calls.length = 0
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 0 })

    expect(sentTo()).toEqual([other])
  })

  it('does not send the owner’s chat, which got the post by the digest, a second time as a reader once the digest is off', async () => {
    await join()
    const botId = await botOf()
    await ownerAsReader(botId)
    const [other] = await addReaders(botId, 1)
    await database.userRole.delete({ where: { userId_roleId: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID } } })
    const runId = await writtenRun(botId)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect(sentTo()).toEqual([OWN_CHAT])

    // The owner may have readers again and has switched the digest off: the readers are taken now
    await database.userRole.create({ data: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
    const stored = await database.botVersion.findFirstOrThrow({ where: { botId } })
    await database.botVersion.update({
      where: { botId_version: { botId, version: stored.version } },
      data: { configuration: { ...ownerConfiguration, destinations: [{ ...digest, mode: 'off' }] } }
    })
    telegram.calls.length = 0
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: `${runId}-resend` })

    expect(sentTo()).toEqual([other])
  })

  it('sends a reader who was not taken nothing of a post that was taken down', async () => {
    await join()
    const botId = await botOf()
    await addReaders(botId, 2)
    await database.userRole.delete({ where: { userId_roleId: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID } } })
    const runId = await writtenRun(botId)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false)
    await database.userRole.create({ data: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
    telegram.calls.length = 0

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: `${runId}-resend` })

    expect(sentTo()).toEqual([])
  })

  it('reads the gate again at each send: the permission taken between two runs, and given back', async () => {
    await join()
    const botId = await botOf()
    const readers = await addReaders(botId, 2)
    await stage.handle(await writtenRun(botId), PUBLISHING_ACTION.Publish, false)
    expect(sentTo().sort()).toEqual([OWN_CHAT, ...readers].sort())

    await database.userRole.delete({ where: { userId_roleId: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID } } })
    telegram.calls.length = 0
    later(HOUR)
    const held = await writtenRun(botId)
    await stage.handle(held, PUBLISHING_ACTION.Publish, false)
    expect(sentTo()).toEqual([OWN_CHAT])
    expect((await reports.of(ANN, botId, held))?.problems.readers).toEqual({
      total: 0,
      reached: 0,
      held: 'no-permission'
    })
    expect(await stateOf(held)).toBe('published')

    await database.userRole.create({ data: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
    telegram.calls.length = 0
    later(HOUR)
    await stage.handle(await writtenRun(botId), PUBLISHING_ACTION.Publish, false)
    expect(sentTo().sort()).toEqual([OWN_CHAT, ...readers].sort())
  })

  it('sends the readers the post, once, of a user an admin put on the service’s keys (the owner’s rule of 2026-12-29)', async () => {
    await join()
    const botId = await botOf()
    const readers = await addReaders(botId, 2)
    await database.serviceKeyUser.create({ data: { userId: ANN.id, enabledAt: now } })
    const runId = await writtenRun(botId)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(sentTo().sort()).toEqual([OWN_CHAT, ...readers].sort())
    expect((await reports.of(ANN, botId, runId))?.problems.readers).toEqual({ total: 2, reached: 2 })
    await database.serviceKeyUser.delete({ where: { userId: ANN.id } })
  })

  it('holds the readers back, whatever their owner’s rights, when the bot is not Ann’s any more', async () => {
    const botId = await botOf()
    await addReaders(botId, 2)
    const runId = await writtenRun(botId)
    // Handed over to a user who may not have readers
    await database.bot.update({ where: { id: botId }, data: { userId: BEA } })
    await database.run.update({ where: { id: runId }, data: { userId: BEA } })

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(sentTo()).toEqual([])
    await database.bot.update({ where: { id: botId }, data: { userId: ANN.id } })
  })

  it.each([RUN_TRIGGER.Preview, RUN_TRIGGER.Test, RUN_TRIGGER.ChannelTest])(
    'never sends a run of the trigger %s to a reader',
    async (trigger) => {
      await join()
      const botId = await botOf()
      await addReaders(botId, 2)
      const runId = await writtenRun(botId, trigger)

      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

      expect(sentTo().filter((chat) => chat !== OWN_CHAT)).toEqual([])
      expect(await database.readerDelivery.count({ where: { runId } })).toBe(0)
      expect(await database.readerSending.count({ where: { runId } })).toBe(0)
    }
  )

  describe('the test post of a digest in its test mode (I-238)', () => {
    /** A run of "Post a test here" of the bot's digest, which is a test. */
    const testPost = (botId: string, destinationId = 'digest'): Promise<string> =>
      writtenRun(botId, RUN_TRIGGER.ChannelTest, destinationId)

    it('writes one post and sends it to the owner’s chat and to each reader, each chat with a delivery of its own', async () => {
      await join()
      const botId = await botOf('test')
      const readers = await addReaders(botId, 3)
      const runId = await testPost(botId)

      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

      expect(sentTo().sort()).toEqual([OWN_CHAT, ...readers].sort())
      expect(new Set(telegram.calls.map(({ body }) => body['text']))).toEqual(
        new Set(['<b>Morning &lt;news&gt;</b>\n\nПерша'])
      )
      expect(await database.writtenPost.count({ where: { runId } })).toBe(1)
      expect(await database.delivery.count({ where: { runId } })).toBe(1)
      expect(await database.readerDelivery.count({ where: { runId, state: 'delivered' } })).toBe(3)
      expect(await stateOf(runId)).toBe('published')
      expect((await reports.of(ANN, botId, runId))?.problems.readers).toEqual({ total: 3, reached: 3 })
    })

    it('goes to the owner’s chat alone where the bot has no reader, as it did', async () => {
      await join()
      const runId = await testPost(await botOf('test'))

      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

      expect(sentTo()).toEqual([OWN_CHAT])
      expect(await database.readerSending.count({ where: { runId } })).toBe(0)
      expect(await database.readerDelivery.count({ where: { runId } })).toBe(0)
    })

    it('reaches the readers where the owner has joined no chat, and the run is published', async () => {
      const botId = await botOf('test')
      const readers = await addReaders(botId, 2)
      const runId = await testPost(botId)

      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

      expect(sentTo().sort()).toEqual(readers.sort())
      expect(await stateOf(runId)).toBe('published')
      expect((await database.delivery.findFirstOrThrow({ where: { runId } })).state).toBe('failed')
    })

    it('fails neither the run nor the others for a reader who blocked the bot', async () => {
      await join()
      const botId = await botOf('test')
      const [first, second] = await addReaders(botId, 2)
      telegram.queue(OK, BLOCKED)
      const runId = await testPost(botId)

      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

      expect(await stateOf(runId)).toBe('published')
      const states = await Promise.all([rowOf(runId, first ?? ''), rowOf(runId, second ?? '')])
      expect(states.map(({ state }) => state).sort()).toEqual(['delivered', 'failed'])
      expect((await reports.of(ANN, botId, runId))?.problems.readers).toEqual({ total: 2, reached: 1 })
    })

    it('gives an owner who is a reader too the post once', async () => {
      await join()
      const botId = await botOf('test')
      await ownerAsReader(botId)
      const [other] = await addReaders(botId, 1)
      const runId = await testPost(botId)

      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

      expect(sentTo().sort()).toEqual([OWN_CHAT, other].sort())
      expect(await database.readerDelivery.count({ where: { runId } })).toBe(1)
    })

    it('sends the owner’s chat alone, and says why, once the owner has not the permission for readers', async () => {
      await join()
      const botId = await botOf('test')
      await addReaders(botId, 2)
      await database.userRole.delete({ where: { userId_roleId: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID } } })
      const runId = await testPost(botId)

      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
      await database.userRole.create({ data: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })

      expect(sentTo()).toEqual([OWN_CHAT])
      expect((await reports.of(ANN, botId, runId))?.problems.readers).toEqual({
        total: 0,
        reached: 0,
        held: 'no-permission'
      })
    })

    it('goes on after a runner stopped half way, and nobody gets it twice', async () => {
      await join()
      const botId = await botOf('test')
      const readers = await addReaders(botId, 4)
      const runId = await testPost(botId)
      calledUntilStopped = 2

      await expect(stage.handle(runId, PUBLISHING_ACTION.Publish, false)).rejects.toThrow('the runner stopped')
      calledUntilStopped = Number.POSITIVE_INFINITY
      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
      await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: `${runId}-resend` })

      expect(sentTo().sort()).toEqual([OWN_CHAT, ...readers].sort())
      expect(await database.readerDelivery.count({ where: { runId, state: 'delivered' } })).toBe(4)
    })

    it('never sends it, at a rest or a resend, to a reader who came after the first sending, nor where the first sending was held', async () => {
      await join()
      // No reader at the first sending, and Telegram limits the owner's chat: the rest comes later, when a reader has joined
      const early = await botOf('test')
      telegram.queue(LIMITED)
      const waiting = await testPost(early)
      await stage.handle(waiting, PUBLISHING_ACTION.Publish, false)
      expect(await stateOf(waiting)).toBe('publishing')
      await addReaders(early, 1, 20)
      telegram.calls.length = 0
      await stage.handle(waiting, PUBLISHING_ACTION.SendRest, false, { later: 0 })
      expect(sentTo()).toEqual([OWN_CHAT])
      await stage.handle(waiting, PUBLISHING_ACTION.Resend, false, { jobId: `${waiting}-resend` })
      expect(sentTo().filter((chat) => chat !== OWN_CHAT)).toEqual([])
      expect(await database.readerDelivery.count({ where: { runId: waiting } })).toBe(0)

      // Held at the first sending for the permission, and given back: a resend still reaches no reader
      const held = await botOf('test')
      await addReaders(held, 2, 30)
      await database.userRole.delete({ where: { userId_roleId: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID } } })
      const refused = await testPost(held)
      await stage.handle(refused, PUBLISHING_ACTION.Publish, false)
      await database.userRole.create({ data: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
      telegram.calls.length = 0
      await stage.handle(refused, PUBLISHING_ACTION.Resend, false, { jobId: `${refused}-resend` })
      expect(sentTo().filter((chat) => chat !== OWN_CHAT)).toEqual([])
      expect(await database.readerDelivery.count({ where: { runId: refused } })).toBe(0)
    })

    it('takes the post down from every chat that has it, and a resend after it sends nothing', async () => {
      await join()
      const botId = await botOf('test')
      await addReaders(botId, 2)
      const runId = await testPost(botId)
      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
      telegram.calls.length = 0

      await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false)
      expect(sentTo('deleteMessage').sort()).toHaveLength(3)
      await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: `${runId}-resend` })

      expect(sentTo()).toEqual([])
      expect(await database.readerDelivery.count({ where: { runId, state: 'deleted' } })).toBe(2)
    })

    it('sends a reader whose chat failed the post again by a resend, and nobody else', async () => {
      await join()
      const botId = await botOf('test')
      const readers = await addReaders(botId, 2)
      telegram.queue(OK, GONE)
      const runId = await testPost(botId)
      await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
      telegram.calls.length = 0

      await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: `${runId}-resend` })

      expect(sentTo()).toHaveLength(1)
      expect(readers).toContain(sentTo()[0])
    })

    it('sends nothing to a reader for a test pressed for another channel, nor for a scheduled run of the digest in test mode', async () => {
      await join()
      const botId = await botOf('test')
      await addReaders(botId, 2)
      const other = await writtenRun(botId, RUN_TRIGGER.ChannelTest, 'another-channel')
      await stage.handle(other, PUBLISHING_ACTION.Publish, false)
      const scheduled = await writtenRun(botId, RUN_TRIGGER.Scheduled, 'digest')
      await stage.handle(scheduled, PUBLISHING_ACTION.Publish, false)

      expect(sentTo().filter((chat) => chat !== OWN_CHAT)).toEqual([])
      expect(await database.readerDelivery.count({ where: { runId: { in: [other, scheduled] } } })).toBe(0)
    })

    it('is refused, as the test of any channel is, once the digest is off', async () => {
      const off = await botOf('off')
      await addReaders(off, 1, 9)

      expect(await runs.testChannel(ANN, off, 'digest')).toEqual({ ok: false, error: RUN_FAILURE.ChannelOff })
    })

    it('never reaches a reader by a preview or a free test, where the digest is a test', async () => {
      await join()
      const botId = await botOf('test')
      await addReaders(botId, 2)
      for (const trigger of [RUN_TRIGGER.Preview, RUN_TRIGGER.Test]) {
        const runId = await writtenRun(botId, trigger, 'digest')
        await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
        expect(await database.readerDelivery.count({ where: { runId } })).toBe(0)
      }
      expect(sentTo().filter((chat) => chat !== OWN_CHAT)).toEqual([])
    })
  })

  it('takes a post down from every chat that got it, and keeps the readers’ records of a post past its 48 hours', async () => {
    await join()
    const botId = await botOf()
    const readers = await addReaders(botId, 3)
    const fresh = await writtenRun(botId)
    await stage.handle(fresh, PUBLISHING_ACTION.Publish, false)
    telegram.calls.length = 0

    await stage.handle(fresh, PUBLISHING_ACTION.TakeDown, false)

    expect(sentTo('deleteMessage').sort()).toEqual([OWN_CHAT, ...readers].sort())
    expect(await database.readerDelivery.count({ where: { runId: fresh, state: 'deleted' } })).toBe(3)

    later(HOUR)
    const old = await writtenRun(botId)
    await stage.handle(old, PUBLISHING_ACTION.Publish, false)
    telegram.calls.length = 0
    later(49 * HOUR)
    await stage.handle(old, PUBLISHING_ACTION.TakeDown, false)
    expect(sentTo('deleteMessage')).toEqual([])
    expect((await rowOf(old, readers[0] ?? '')).error).toBe(
      'Telegram lets a message of a private chat be deleted for 48 hours only'
    )
    // The answer names no reader
    await stage.handle(old, PUBLISHING_ACTION.Clear, false, { askedBy: ANN.id })
    expect(await database.readerDelivery.count({ where: { runId: old } })).toBe(0)
    expect(await database.readerSending.count({ where: { runId: old } })).toBe(0)
  })

  it('takes down a post that never went out with no call to Telegram', async () => {
    const botId = await botOf()
    await addReaders(botId, 1)
    const runId = await writtenRun(botId)

    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false)

    expect(telegram.calls).toEqual([])
    expect(chats()).toEqual([])
  })

  it('counts the readers a run reached and who failed, as numbers alone', async () => {
    const botId = await botOf()
    const readers = await addReaders(botId, 3)
    telegram.queue(BLOCKED)
    const runId = await writtenRun(botId)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    const report = await reports.of(ANN, botId, runId)

    expect(report?.problems.readers).toEqual({ total: 3, reached: 2 })
    expect(JSON.stringify(report)).not.toContain(readers[0] ?? 'none')
  })
})
