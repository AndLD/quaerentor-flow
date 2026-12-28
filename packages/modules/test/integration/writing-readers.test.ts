import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import { STAGE } from '@quaerentor/kernel'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/index.js'
import { ApiKeys, UserKeys } from '../../src/accounts/index.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createReaderFeed } from '../../src/readers/index.js'
import { RUN_FAILURE, Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { WritingStage } from '../../src/writing/application/writing-stage.js'
import { Writings } from '../../src/writing/application/writings.js'
import { GeminiModels } from '../../src/writing/infrastructure/gemini-models.js'
import { PrismaFixedItemRecords } from '../../src/writing/infrastructure/prisma-fixed-item-records.js'
import { PrismaItemStore } from '../../src/writing/infrastructure/prisma-item-store.js'
import { PrismaWrittenPostRepository } from '../../src/writing/infrastructure/prisma-written-post-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { keysAre } from '../support/key-check.js'
import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { OPEN_TOPIC_GATE } from '../support/open-topic-gate.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { runKeysOf } from '../support/run-keys.js'
import { createGeminiStub, geminiAnswer, GeminiRoute } from '../support/search/stubs/replay-stub.js'
import { MemoryFixedItemRecords } from '../support/writing/fakes/memory-fixed-item-records.js'
import { NO_FIXED_ITEM_SOURCES } from '../support/writing/fakes/no-fixed-item-sources.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const KEY = `AIza${'k'.repeat(35)}`
let now = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => now }
let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
const botId = (n: number): string => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`

const KEPT = [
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
]

const [main] = ownerConfiguration.destinations
if (main === undefined) throw new Error('the configuration has a destination')

/** What the writing makes of a bot whose digest has its owner's own chat off and has readers (task 27.2). */
describe('the writing for the readers of a bot', () => {
  const gemini = createGeminiStub()
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let stage: WritingStage
  let bots: Bots
  let posts: PrismaWrittenPostRepository
  let nextBotId = botId(1)

  const botOf = async (id: string, readers: number, mode: 'live' | 'off' = 'off'): Promise<string> => {
    nextBotId = id
    await bots.create(ANN, {
      name: 'For readers',
      configuration: {
        ...ownerConfiguration,
        destinations: [{ ...main, id: 'digest', network: NETWORK.Digest, channel: DIGEST_CHANNEL, mode }]
      }
    })
    for (let n = 0; n < readers; n += 1) {
      const telegramId = BigInt(id.slice(-2)) * 1000n + BigInt(n)
      await database.telegramReader.create({
        data: { telegramId, name: 'r', language: 'uk', state: 'active', stateAt: now, joinedAt: now }
      })
      await database.readerBot.create({ data: { telegramId, botId: id, addedAt: now } })
    }
    return id
  }

  /** Writes a run of the bot; how many requests of the model it took, and the destinations it wrote for. */
  const written = async (id: string): Promise<{ requests: number; destinations: string[] }> => {
    for (const answer of KEPT) gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    const started = await runs.runNow(ANN, id)
    if (!started.ok) throw new Error(`refused: ${started.error}`)
    const runId = started.value.id
    await runs.begin(runId, STAGE.Search)
    await runs.recordCandidates(runId, [
      {
        topicId: 'economy',
        query: 'курс',
        title: 'НБУ зберіг облікову ставку 15,5 %',
        link: `https://example.com/${id}`,
        source: 'example.com',
        summary: 'Ставка — 15,5 %.',
        publishedAt: new Date(now.getTime() - 3_600_000),
        foundBy: ['tavily'],
        fate: 'found'
      }
    ])
    await runs.complete(runId, STAGE.Search)
    const before = gemini.requestsOf(GeminiRoute.GenerateContent).length
    await stage.handle(runId, 1)
    return {
      requests: gemini.requestsOf(GeminiRoute.GenerateContent).length - before,
      destinations: (await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId)).map(
        ({ destinationId }) => destinationId
      )
    }
  }

  beforeAll(async () => {
    await gemini.start()
    const test = await createTestDatabase('writing_readers')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    const queue = new InMemoryJobQueue()
    bots = new Bots(new PrismaBotRepository(database), new BotSchedules(queue), clock, () => nextBotId, largeLimits())
    const feed = createReaderFeed(database, clock)
    runs = new Runs(
      new PrismaRunRepository(database, feed),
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
    const log = createLogger({ service: 'runner', level: 'silent' })
    posts = new PrismaWrittenPostRepository(database)
    stage = new WritingStage(
      runs,
      bots,
      runKeysOf(new UserKeys(keys, new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())),
      new GeminiModels({ apiUrl: gemini.url, model: 'gemini-test', fallbackModel: undefined }, log, clock),
      new PrismaItemStore(database, clock),
      posts,
      NO_FIXED_ITEM_SOURCES,
      new PrismaFixedItemRecords(database, clock),
      clock,
      newId,
      log,
      OPEN_TOPIC_GATE,
      feed
    )
    await database.userRole.create({ data: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
  })

  afterAll(async () => {
    await gemini.stop()
    await database.$disconnect()
    await drop()
  })

  it('writes the digest of an owner whose own chat is off once, whether the bot has one reader or fifty', async () => {
    const one = await written(await botOf(botId(1), 1))
    now = new Date(now.getTime() + 3 * 3_600_000)
    const many = await written(await botOf(botId(2), 50))

    expect(one.destinations).toEqual(['digest'])
    expect(many.destinations).toEqual(['digest'])
    expect(one.requests).toBeGreaterThan(0)
    expect(many.requests).toBe(one.requests)
  })

  it('starts no run, and writes nothing, for an owner’s chat that is off and a bot with no reader', async () => {
    const id = await botOf(botId(3), 0)

    expect(await runs.runNow(ANN, id)).toEqual({ ok: false, error: RUN_FAILURE.NoLiveChannel })
  })

  it('starts no run for a bot whose readers its owner may not have', async () => {
    const id = await botOf(botId(4), 2)
    await database.userRole.delete({ where: { userId_roleId: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID } } })

    expect(await runs.runNow(ANN, id)).toEqual({ ok: false, error: RUN_FAILURE.NoLiveChannel })
    await database.userRole.create({ data: { userId: ANN.id, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
  })

  it('writes a digest that is live as it always did, for any number of readers', async () => {
    const live = await written(await botOf(botId(5), 3, 'live'))

    expect(live.destinations).toEqual(['digest'])
  })
})
