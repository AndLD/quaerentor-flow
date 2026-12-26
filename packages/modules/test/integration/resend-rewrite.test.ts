import { noFollower } from '../support/no-follower.js'
import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { MemoryFixedItemRecords } from '../support/writing/fakes/memory-fixed-item-records.js'
import { botConfigurationSchema, PUBLISHING_ACTION } from '@quaerentor/contracts'
import { STAGE } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../src/accounts/index.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots, tokenPlace } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { PublishingStage } from '../../src/publishing/application/publishing-stage.js'
import { PrismaDeliveryRepository } from '../../src/publishing/infrastructure/prisma-delivery-repository.js'
import { PrismaRunEraser } from '../../src/publishing/infrastructure/prisma-run-eraser.js'
import { TelegramPublisher } from '../../src/publishing/infrastructure/telegram-publisher.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { RewritePosts } from '../../src/writing/application/rewrite-posts.js'
import { WritingStage } from '../../src/writing/application/writing-stage.js'
import { Writings } from '../../src/writing/application/writings.js'
import { GeminiModels } from '../../src/writing/infrastructure/gemini-models.js'
import { PrismaFixedItemRecords } from '../../src/writing/infrastructure/prisma-fixed-item-records.js'
import { PrismaItemStore } from '../../src/writing/infrastructure/prisma-item-store.js'
import { PrismaWrittenPostRepository } from '../../src/writing/infrastructure/prisma-written-post-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { keysAre } from '../support/key-check.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { TelegramStub } from '../support/publishing/telegram-stub.js'
import { createGeminiStub, geminiAnswer, GeminiRoute } from '../support/search/stubs/replay-stub.js'
import { anApiFixedItem } from '../support/writing/builders/fixed-item.js'
import { createTestDatabase } from './support/test-database.js'
import { runKeysOf } from '../support/run-keys.js'
import { OPEN_TOPIC_GATE } from '../support/open-topic-gate.js'
import { FakeDigestOutlet } from '../support/publishing/fake-digest-outlet.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const KEY = `AIza${'k'.repeat(35)}`
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const now = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => now }

let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

const rates = Object.fromEntries(
  Object.entries(anApiFixedItem('https://api.test')).filter(([key]) => key !== 'topicId')
)
// Read through the schema, as the API reads a bot: the item's topic is the one that holds it
const configuration = botConfigurationSchema.parse({
  ...ownerConfiguration,
  topics: ownerConfiguration.topics.map((topic) => (topic.id === 'economy' ? { ...topic, fixedItems: [rates] } : topic))
})

const SELECTED = [
  { items: [{ ref: 'c1', verdict: 'keep', topicId: 'economy', partId: null, importance: 4, excludedGroup: null }] },
  { events: [{ refs: ['n1'], storedRef: null }] }
]
const ITEMS = { items: [{ ref: 'i1', emoji: '💵', numbers: ['15,5'], dates: [] }], summary: null }
const CLEAN = {
  texts: [
    { ref: 't1', problems: [], corrected: null, inLanguage: true },
    { ref: 't2', problems: [], corrected: null, inLanguage: true }
  ]
}

describe('a resend of a post that reached no destination (I-110)', () => {
  const gemini = createGeminiStub()
  const telegram = new TelegramStub()
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let writing: WritingStage
  let publishing: PublishingStage
  let posts: PrismaWrittenPostRepository
  let rate = '41.5'

  beforeAll(async () => {
    await gemini.start()
    await telegram.start()
    const test = await createTestDatabase('resend_rewrite')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    const queue = new InMemoryJobQueue()
    const bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(queue),
      clock,
      () => BOT_ID,
      largeLimits()
    )
    await bots.create(ANN, { name: 'News', configuration })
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
    const keys = new PrismaApiKeyRepository(database)
    await new ApiKeys(keys, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(ANN.id, 'gemini', KEY)
    const userKeys = new UserKeys(keys, new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())
    const log = createLogger({ service: 'runner', level: 'silent' })
    const models = new GeminiModels({ apiUrl: gemini.url, model: 'gemini-test', fallbackModel: undefined }, log, clock)
    const items = new PrismaItemStore(database, clock)
    posts = new PrismaWrittenPostRepository(database)
    const records = new PrismaFixedItemRecords(database, clock)
    const sources = {
      requests: { fetch: () => Promise.resolve({ body: `[{"rate": ${rate}}]` }), textAt: () => undefined },
      secrets: { secretOf: () => Promise.resolve(null) },
      searchOf: () => Promise.reject(new Error('no search of a fixed item is expected'))
    }
    writing = new WritingStage(
      runs,
      bots,
      runKeysOf(userKeys),
      models,
      items,
      posts,
      sources,
      records,
      clock,
      newId,
      log,
      OPEN_TOPIC_GATE
    )
    publishing = new PublishingStage(
      runs,
      bots,
      new BotSecrets(tokens, new MemoryRequestSecrets(), new FakeCipher()),
      new Writings(posts, new MemoryFixedItemRecords()),
      new PrismaDeliveryRepository(database),
      new TelegramPublisher(telegram.url),
      queue,
      clock,
      log,
      new PrismaRunEraser(database),
      new RecordingNotifier(),
      new RewritePosts(bots, runKeysOf(userKeys), models, items, posts, sources, records, clock, log),
      new FakeDigestOutlet(),
      noFollower
    )
  })

  afterAll(async () => {
    await gemini.stop()
    await telegram.stop()
    await database.$disconnect()
    await drop()
  })

  it('fills the fixed item anew, writes the post again with its stored footer line, and sends that', async () => {
    for (const answer of [...SELECTED, ITEMS, { text: 'Гарного вам дня' }, CLEAN])
      gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    const started = await runs.runNow(ANN, BOT_ID)
    const runId = started.ok ? started.value.id : ''
    await runs.begin(runId, STAGE.Search)
    await runs.recordCandidates(runId, [
      {
        topicId: 'economy',
        query: 'курс',
        title: 'НБУ зберіг облікову ставку 15,5 %',
        link: 'https://example.com/rate',
        source: 'example.com',
        summary: 'Ставка — 15,5 %.',
        publishedAt: new Date(now.getTime() - 3_600_000),
        foundBy: ['tavily'],
        fate: 'found'
      }
    ])
    await runs.complete(runId, STAGE.Search)
    await writing.handle(runId, 1)
    telegram.queue({ status: 400, body: { ok: false, error_code: 400, description: 'Bad Request' } })
    await publishing.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({ state: 'not_delivered' })

    rate = '42.25'
    telegram.calls.length = 0
    const asked = gemini.requestsOf(GeminiRoute.GenerateContent).length
    for (const answer of [ITEMS, CLEAN]) gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    await publishing.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'resend-1' })

    const sent = JSON.stringify(telegram.calls.map(({ body }) => body))
    expect(sent).toContain('42,25')
    expect(sent).not.toContain('41,50')
    expect(sent).toContain('Гарного вам дня')
    // The writing and the language check, and no request for a new footer line
    expect(gemini.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(asked + 2)
    expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({ state: 'published' })
    expect(await database.delivery.findMany({ where: { runId } })).toEqual([
      expect.objectContaining({ state: 'delivered' })
    ])

    // A post with media and no line of the model is replaced as it is written
    await posts.replace(runId, [
      {
        runId,
        destinationId: 'main',
        botId: BOT_ID,
        blocks: [],
        media: { kind: 'photo', url: 'https://example.com/a.jpg' },
        createdAt: now
      }
    ])
    expect(await posts.ofRun(runId)).toEqual([expect.objectContaining({ media: expect.anything() as unknown })])
  })
})
