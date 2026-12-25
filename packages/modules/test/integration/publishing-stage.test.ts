import { noFollower } from '../support/no-follower.js'
import { MemoryFixedItemRecords } from '../support/writing/fakes/memory-fixed-item-records.js'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { PUBLISHING_ACTION } from '@quaerentor/contracts'
import { PostBlockKind, STAGE } from '@quaerentor/kernel'
import { createUser } from '../support/accounts/create-user.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots, tokenPlace } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { MessageNotSent } from '../../src/publishing/application/network-publisher.js'
import { PublishingStage } from '../../src/publishing/application/publishing-stage.js'
import { PrismaRunEraser } from '../../src/publishing/infrastructure/prisma-run-eraser.js'
import { PrismaRunPostSource } from '../../src/publishing/infrastructure/prisma-run-post-source.js'
import { PrismaDeliveryRepository } from '../../src/publishing/infrastructure/prisma-delivery-repository.js'
import { TelegramPublisher } from '../../src/publishing/infrastructure/telegram-publisher.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { Writings } from '../../src/writing/application/writings.js'
import { PrismaWrittenPostRepository } from '../../src/writing/infrastructure/prisma-written-post-repository.js'
import { FakeRewriter } from '../support/publishing/fake-rewriter.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { TelegramStub } from '../support/publishing/telegram-stub.js'
import { createTestDatabase } from './support/test-database.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { FakeDigestOutlet } from '../support/publishing/fake-digest-outlet.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
let now = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => now }

let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

describe('the publishing stage against the stub of Telegram', () => {
  const telegram = new TelegramStub()
  let database: Database
  const publishingNotifier = new RecordingNotifier()
  let drop: () => Promise<void>
  let runs: Runs
  let stage: PublishingStage
  let posts: PrismaWrittenPostRepository
  let bots: Bots

  /** A run of the bot whose writing ended with a post for its destination. */
  async function writtenRun(): Promise<string> {
    const started = await runs.runNow(ANN, BOT_ID)
    const runId = started.ok ? started.value.id : ''
    for (const step of [STAGE.Search, STAGE.Writing] as const) {
      await runs.begin(runId, step)
      await runs.complete(runId, step)
    }
    await posts.save({
      runId,
      destinationId: 'main',
      botId: BOT_ID,
      blocks: [{ kind: PostBlockKind.Lines, lines: ['<b>Новини</b>', 'Перша'] }],
      media: { kind: 'photo', url: 'https://example.com/a.jpg' },
      createdAt: now
    })
    return runId
  }

  beforeAll(async () => {
    await telegram.start()
    const test = await createTestDatabase('publishing_stage')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    const queue = new InMemoryJobQueue()
    bots = new Bots(new PrismaBotRepository(database), new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
    await bots.create(ANN, {
      name: 'News',
      configuration: { ...ownerConfiguration, retention: { enabled: true, days: 3 } }
    })
    const tokens = new PrismaDestinationTokenRepository(database)
    const record = new FakeCipher().encrypt(TOKEN, tokenPlace(BOT_ID, 'main'))
    await tokens.save({ botId: BOT_ID, destinationId: 'main', record, hint: '…Dsaw', keyId: 'k', at: now })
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
      publishingNotifier,
      new FakeRewriter(async () => {
        const bot = await bots.read(ANN, BOT_ID)
        if (!bot.ok) throw new Error('no bot')
        return bot.value.version
      }),
      new FakeDigestOutlet(),
      noFollower
    )
  })

  afterAll(async () => {
    await telegram.stop()
    await database.$disconnect()
    await drop()
  })

  it("posts once for a publishing job delivered twice, with the bot's own token, and keeps the ids of its messages", async () => {
    const runId = await writtenRun()

    await Promise.all([
      stage.handle(runId, PUBLISHING_ACTION.Publish, false),
      stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    ])

    expect(telegram.calls.map(({ token, method, body }) => [token, method, body['chat_id']])).toEqual([
      [TOKEN, 'sendPhoto', '@owner_channel'],
      [TOKEN, 'sendMessage', '@owner_channel']
    ])
    expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({ state: 'published' })
    expect(await database.delivery.findMany({ where: { runId } })).toEqual([
      expect.objectContaining({
        state: 'delivered',
        messages: [expect.objectContaining({ id: 101 }), expect.objectContaining({ id: 102 })]
      })
    ])
  })

  it('tries again after a limit of requests, sending only the messages without an id, and deletes the post after its retention', async () => {
    telegram.calls.length = 0
    const runId = await writtenRun()
    telegram.queue({ status: 200, body: { ok: true, result: { message_id: 7 } } })
    telegram.queue({
      status: 429,
      body: { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 2 } }
    })

    await expect(stage.handle(runId, PUBLISHING_ACTION.Publish, false)).rejects.toMatchObject({ retryAfterMs: 2000 })
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    now = new Date(now.getTime() + 4 * 24 * 3_600_000)
    expect(await stage.deleteExpired()).toBe(2)

    expect(telegram.calls.map(({ method }) => method)).toEqual([
      'sendPhoto',
      'sendMessage',
      'sendMessage',
      'deleteMessage',
      'deleteMessage',
      'deleteMessage',
      'deleteMessage'
    ])
    expect(await database.delivery.findMany({ where: { runId } })).toEqual([
      expect.objectContaining({ state: 'deleted' })
    ])

    const shown = await writtenRun()
    await stage.handle(shown, PUBLISHING_ACTION.Publish, false)
    await stage.handle(shown, PUBLISHING_ACTION.TakeDown, false, { askedBy: ANN.id })
    expect(await database.delivery.findMany({ where: { runId: shown } })).toEqual([
      expect.objectContaining({ state: 'deleted' })
    ])
    // The person who asked is told how many messages came down (I-115)
    expect(publishingNotifier.told.filter(({ kind }) => kind === 'post.taken_down')).toEqual([
      expect.objectContaining({
        userId: ANN.id,
        params: expect.objectContaining({ outcome: 'taken_down', runId: shown, messages: 2 }) as object
      })
    ])
  })

  it("deletes a post sent before the retention was turned on, by the period of the bot's newest version", async () => {
    const keep = async (enabled: boolean): Promise<void> => {
      const bot = await bots.read(ANN, BOT_ID)
      if (!bot.ok) throw new Error('no bot')
      const configuration = { ...bot.value.configuration, retention: { enabled, days: 3 } }
      const saved = await bots.update(ANN, BOT_ID, { version: bot.value.version, configuration })
      if (!saved.ok) throw new Error('the bot was not saved')
    }
    await keep(false)
    const runId = await writtenRun()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    now = new Date(now.getTime() + 4 * 24 * 3_600_000)
    await stage.deleteExpired()
    expect(await database.delivery.findMany({ where: { runId } })).toEqual([
      expect.objectContaining({ state: 'delivered' })
    ])

    await keep(true)
    await stage.deleteExpired()

    expect(await database.delivery.findMany({ where: { runId } })).toEqual([
      expect.objectContaining({ state: 'deleted' })
    ])
  })

  it('sends the rest of a post later by itself, and by a resend after a message with no answer', async () => {
    telegram.calls.length = 0
    const refused = { status: 400, body: { ok: false, error_code: 400, description: 'Bad Request' } }
    const sentFirst = { status: 200, body: { ok: true, result: { message_id: 500 } } }
    const runId = await writtenRun()
    telegram.queue(sentFirst, refused)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({ state: 'publishing' })
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 0 })

    expect(telegram.calls.map(({ method, body }) => [method, body['chat_id']])).toEqual([
      ['sendPhoto', '@owner_channel'],
      ['sendMessage', '@owner_channel'],
      ['sendMessage', '@owner_channel']
    ])
    expect(telegram.calls[2]?.body['text']).toBe(telegram.calls[1]?.body['text'])
    expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({ state: 'published' })

    const left = await writtenRun()
    telegram.queue(sentFirst, refused, refused, refused)
    await stage.handle(left, PUBLISHING_ACTION.Publish, false)
    await stage.handle(left, PUBLISHING_ACTION.SendRest, false, { later: 0 })
    await stage.handle(left, PUBLISHING_ACTION.SendRest, false, { later: 1 })
    expect(await database.delivery.findMany({ where: { runId: left } })).toEqual([
      expect.objectContaining({ state: 'partly' })
    ])
    telegram.calls.length = 0
    await Promise.all([
      stage.handle(left, PUBLISHING_ACTION.Resend, false, { jobId: 'one' }),
      stage.handle(left, PUBLISHING_ACTION.Resend, false, { jobId: 'two' })
    ])

    expect(telegram.calls.map(({ method }) => method)).toEqual(['sendMessage'])
    expect(await database.delivery.findMany({ where: { runId: left } })).toEqual([
      expect.objectContaining({ state: 'delivered', error: null })
    ])
    expect(await database.run.findUnique({ where: { id: left } })).toMatchObject({ state: 'published' })
  })

  it('tells the user how much of a post a channel got and why, when the rest does not go out (I-109)', async () => {
    const runId = await writtenRun()
    const refused = { status: 403, body: { ok: false, error_code: 403, description: 'Forbidden: bot was kicked' } }
    telegram.queue({ status: 200, body: { ok: true, result: { message_id: 41 } } })
    telegram.queue(refused)
    telegram.queue(refused)
    telegram.queue(refused)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 0 })
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 1 })

    const told = publishingNotifier.told.filter(
      ({ kind, params }) => kind === 'post.partly_delivered' && params?.['runId'] === runId
    )
    expect(told).toEqual([
      expect.objectContaining({
        params: expect.objectContaining({
          runId,
          channel: '@owner_channel',
          sent: 1,
          total: 2,
          reason: expect.stringContaining('kicked') as string
        }) as object
      })
    ])
    expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({ state: 'published' })
  })

  it('keeps a delivery with no retention, and its error', async () => {
    const repository = new PrismaDeliveryRepository(database)
    const runId = await writtenRun()

    const opened = await repository.open(
      { runId, destinationId: 'second', botId: BOT_ID, chat: '@c', messages: [] },
      now
    )
    await repository.save({ ...opened, state: 'failed', error: 'the destination has no token' }, now)

    const [saved] = (await repository.ofRun(runId)).filter((delivery) => delivery.destinationId === 'second')
    expect(saved).toEqual({
      runId,
      destinationId: 'second',
      botId: BOT_ID,
      chat: '@c',
      messages: [],
      state: 'failed',
      error: 'the destination has no token'
    })
  })

  it('takes a message that got no answer in time as one that may have gone out', async () => {
    const silent = createServer(() => undefined)
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${String((silent.address() as AddressInfo).port)}`

    await expect(new TelegramPublisher(url, 50).send(TOKEN, '@c', { kind: 'text', body: 'x' })).rejects.toMatchObject({
      failure: 'unanswered'
    })
    silent.closeAllConnections()
    silent.close()
  })

  it('tells the code of the network error of a dropped send, never the token (I-57)', async () => {
    telegram.queue({ status: 200, body: {}, broken: true })

    const failure = await new TelegramPublisher(telegram.url)
      .send(TOKEN, '@c', { kind: 'text', body: 'x' })
      .catch((error: unknown) => error as MessageNotSent)

    expect(failure).toMatchObject({ failure: 'passing' })
    expect((failure as MessageNotSent).message).toMatch(
      /^Telegram could not be reached for sendMessage: (ECONNRESET|UND_ERR_SOCKET)$/
    )
    expect((failure as MessageNotSent).message).not.toContain(TOKEN)
  })

  it("answers Telegram's refusals by their kind, never naming the token, and takes a deleted message as gone", async () => {
    const publisher = new TelegramPublisher(telegram.url)
    telegram.queue({ status: 401, body: { ok: false, error_code: 401, description: 'Unauthorized' } })
    telegram.queue({
      status: 400,
      body: { ok: false, error_code: 400, description: 'Bad Request: message to delete not found' }
    })
    telegram.queue({ status: 200, body: { ok: true, result: true } })
    telegram.queue({ status: 403, body: { ok: false } })

    const refused = publisher.send(TOKEN, '@c', { kind: 'text', body: 'x' })
    await expect(refused).rejects.toMatchObject({
      failure: 'lasting',
      message: 'Telegram refused sendMessage: 401 Unauthorized'
    })
    await expect(publisher.delete(TOKEN, '@c', 1)).resolves.toBeUndefined()
    await expect(publisher.send(TOKEN, '@c', { kind: 'video', body: 'https://example.com/v.mp4' })).rejects.toThrow(
      'Telegram gave no message'
    )
    await expect(publisher.delete(TOKEN, '@c', 2)).rejects.toThrow(MessageNotSent)
    // A 403 is a receiver who put the bot out, which no other refusal is
    telegram.queue({ status: 403, body: { ok: false, description: 'Forbidden: bot was blocked by the user' } })
    telegram.queue({ status: 401, body: { ok: false, description: 'Unauthorized' } })
    await expect(publisher.send(TOKEN, '@c', { kind: 'text', body: 'x' })).rejects.toMatchObject({ blocked: true })
    await expect(publisher.send(TOKEN, '@c', { kind: 'text', body: 'x' })).rejects.toMatchObject({ blocked: false })
    await expect(
      new TelegramPublisher('http://127.0.0.1:9').send(TOKEN, '@c', { kind: 'text', body: 'x' })
    ).rejects.toMatchObject({
      failure: 'passing'
    })
  })

  it('sends every message of a post into the topic of a group, sends the rest again and takes it down there', async () => {
    const [main] = ownerConfiguration.destinations
    const bot = await bots.read(ANN, BOT_ID)
    await bots.update(ANN, BOT_ID, {
      version: bot.ok ? bot.value.version : 0,
      configuration: {
        ...ownerConfiguration,
        retention: { enabled: true, days: 3 },
        destinations: main === undefined ? [] : [{ ...main, channel: '-1001234567890/42' }]
      }
    })
    await database.run.deleteMany()
    telegram.calls.length = 0
    const runId = await writtenRun()
    const closed = {
      status: 400,
      body: { ok: false, error_code: 400, description: 'Bad Request: TOPIC_CLOSED' }
    }
    // The photo goes out; the text is refused by the run's sending and by the two later sendings of the rest
    telegram.queue({ status: 200, body: { ok: true, result: { message_id: 300 } } }, closed, closed, closed)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, true)
    expect(await database.delivery.findMany({ where: { runId } })).toEqual([
      expect.objectContaining({
        chat: '-1001234567890/42',
        state: 'partly',
        error: 'Telegram refused sendMessage: 400 Bad Request: TOPIC_CLOSED (the topic of the group is closed)'
      })
    ])
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, true)
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, true, { later: 1 })
    await stage.handle(runId, PUBLISHING_ACTION.Resend, true)
    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, true)

    expect(telegram.calls.map(({ method, body }) => [method, body['chat_id'], body['message_thread_id']])).toEqual([
      ['sendPhoto', '-1001234567890', 42],
      ['sendMessage', '-1001234567890', 42],
      ['sendMessage', '-1001234567890', 42],
      ['sendMessage', '-1001234567890', 42],
      ['sendMessage', '-1001234567890', 42],
      ['deleteMessage', '-1001234567890', undefined],
      ['deleteMessage', '-1001234567890', undefined]
    ])
    expect(await database.delivery.findMany({ where: { runId } })).toEqual([
      expect.objectContaining({ state: 'deleted' })
    ])
  })

  describe('the posts of previews and of test runs (I-128)', () => {
    const DAY = 24 * 3_600_000

    /** A finished run of the bot with its post, one candidate and one fixed item, started `ago` days before now. */
    async function leftBy(trigger: string, state: string, ago: number): Promise<string> {
      const runId = newId()
      const at = new Date(now.getTime() - ago * DAY)
      await database.run.create({
        data: {
          id: runId,
          botId: BOT_ID,
          userId: ANN.id,
          botVersion: 1,
          trigger,
          state,
          stages: {},
          createdAt: at,
          updatedAt: at
        }
      })
      await posts.save({
        runId,
        destinationId: 'main',
        botId: BOT_ID,
        blocks: [{ kind: PostBlockKind.Lines, lines: ['<b>Новини</b>', 'Перша'] }],
        media: { kind: 'photo', url: 'https://example.com/a.jpg' },
        generatedText: 'Text of the footer',
        createdAt: at
      })
      await database.runCandidate.create({
        data: {
          runId,
          position: 0,
          topicId: 't',
          query: 'q',
          title: 'A story',
          link: 'https://example.com/story',
          source: 'example.com',
          summary: 'What happened',
          publishedAt: at,
          foundBy: [],
          fate: 'found'
        }
      })
      await database.runFixedItem.create({ data: { runId, itemId: 'i', botId: BOT_ID, reason: 'none', createdAt: at } })
      return runId
    }

    const leftOf = async (
      runId: string
    ): Promise<{ posts: number; emptied: number; candidates: number; fixedItems: number; run: number }> => ({
      posts: await database.writtenPost.count({ where: { runId } }),
      emptied: await database.writtenPost.count({ where: { runId, deletedAt: { not: null }, blocks: { equals: [] } } }),
      candidates: await database.runCandidate.count({ where: { runId } }),
      fixedItems: await database.runFixedItem.count({ where: { runId } }),
      run: await database.run.count({ where: { id: runId } })
    })

    it('empties the posts of a preview and of a test run past 7 days, and keeps a fresh one, a published post and a run that works', async () => {
      const preview = await leftBy('preview', 'previewed', 8)
      const test = await leftBy('test', 'previewed', 9)
      const fresh = await leftBy('preview', 'previewed', 6)
      const published = await leftBy('manual', 'published', 30)
      const working = await leftBy('preview', 'writing', 8)
      const before = await database.writtenPost.count({ where: { deletedAt: { not: null } } })

      expect(await stage.deleteExpired()).toBe(2)

      for (const runId of [preview, test])
        expect(await leftOf(runId)).toEqual({ posts: 1, emptied: 1, candidates: 0, fixedItems: 0, run: 1 })
      for (const runId of [fresh, published, working])
        expect(await leftOf(runId)).toEqual({ posts: 1, emptied: 0, candidates: 1, fixedItems: 1, run: 1 })
      expect(await database.writtenPost.findFirst({ where: { runId: preview } })).toMatchObject({
        media: null,
        generatedText: null,
        deletedAt: now
      })
      expect(await database.writtenPost.count({ where: { deletedAt: { not: null } } })).toBe(before + 2)

      // An emptied post is no sample for the landing page
      expect(await new PrismaRunPostSource(database).postOfRun(preview)).toBeUndefined()
      expect(await new PrismaRunPostSource(database).postOfRun(published)).toBeDefined()

      // The next pass finds nothing more to empty
      expect(await stage.deleteExpired()).toBe(0)
    })

    it('empties the post of a channel test past 7 days by the rule of a preview, and keeps a younger one (I-151)', async () => {
      const old = await leftBy('channel_test', 'published', 8)
      const young = await leftBy('channel_test', 'published', 6)

      expect(await stage.deleteExpired()).toBe(1)

      expect(await leftOf(old)).toEqual({ posts: 1, emptied: 1, candidates: 0, fixedItems: 0, run: 1 })
      expect(await leftOf(young)).toEqual({ posts: 1, emptied: 0, candidates: 1, fixedItems: 1, run: 1 })
      expect(await database.writtenPost.findFirst({ where: { runId: old } })).toMatchObject({
        media: null,
        generatedText: null,
        deletedAt: now
      })
      expect(await new PrismaRunPostSource(database).postOfRun(old)).toBeUndefined()
      expect(await stage.deleteExpired()).toBe(0)
    })

    it('empties the post of a preview whose bot keeps no retention,', async () => {
      const keep = async (enabled: boolean): Promise<void> => {
        const bot = await bots.read(ANN, BOT_ID)
        if (!bot.ok) throw new Error('no bot')
        const configuration = { ...bot.value.configuration, retention: { enabled, days: 3 } }
        const saved = await bots.update(ANN, BOT_ID, { version: bot.value.version, configuration })
        if (!saved.ok) throw new Error('the bot was not saved')
      }
      await keep(false)
      const preview = await leftBy('preview', 'previewed', 10)

      expect(await stage.deleteExpired()).toBe(1)
      expect(await leftOf(preview)).toMatchObject({ emptied: 1, candidates: 0 })
      await keep(true)
    })
  })
})
