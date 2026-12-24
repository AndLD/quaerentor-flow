import { STAGE } from '@quaerentor/kernel'
import { ApiKeys, PrismaServiceKeySwitch, UserKeys } from '../../src/accounts/index.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { RunKeys, ServiceKeys } from '../../src/service-keys/index.js'
import { ServiceKeyPool } from '../../src/service-keys/application/service-key-pool.js'
import { keyedFetch } from '../../src/service-keys/infrastructure/keyed-fetch.js'
import { PrismaServiceKeyRepository } from '../../src/service-keys/infrastructure/prisma-service-key-repository.js'
import { WritingStage } from '../../src/writing/application/writing-stage.js'
import { GeminiModels } from '../../src/writing/infrastructure/gemini-models.js'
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
import { createGeminiStub, geminiAnswer, GeminiRoute } from '../support/search/stubs/replay-stub.js'
import { NO_FIXED_ITEM_SOURCES } from '../support/writing/fakes/no-fixed-item-sources.js'
import { MemoryFixedItemRecords } from '../support/writing/fakes/memory-fixed-item-records.js'
import { PrismaFixedItemRecords } from '../../src/writing/infrastructure/prisma-fixed-item-records.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const OWN_KEY = `AIza${'o'.repeat(35)}`
const SERVICE_KEY = `AIza${'s'.repeat(35)}`
const SERVICE_KEY_ID = '00000000-0000-4000-8000-0000000000e1'
let now = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => now }
let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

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

describe("a run of a user's bots on the service's keys, against the stub of the model (task 13.21)", () => {
  const gemini = createGeminiStub()
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let stage: WritingStage
  let pool: ServiceKeyPool
  let serviceKeys: PrismaServiceKeyRepository

  /** A run of the bot at the writing stage, whose search found a candidate of its own link. */
  async function searchedRun(link: string): Promise<string> {
    // The runs before it are over, and its window opens after theirs
    await database.run.updateMany({
      where: { state: { in: ['queued', 'searching', 'writing', 'publishing'] } },
      data: { state: 'published' }
    })
    now = new Date(now.getTime() + 3 * 3_600_000)
    const started = await runs.runNow(ANN, BOT_ID)
    const runId = started.ok ? started.value.id : ''
    await runs.begin(runId, STAGE.Search)
    await runs.recordCandidates(runId, [
      {
        topicId: 'economy',
        query: 'курс',
        title: 'НБУ зберіг облікову ставку 15,5 %',
        link,
        source: 'example.com',
        summary: 'Ставка — 15,5 %.',
        publishedAt: new Date(now.getTime() - 3_600_000),
        foundBy: ['tavily'],
        fate: 'found'
      }
    ])
    await runs.complete(runId, STAGE.Search)
    return runId
  }

  const sentWith = (): string[] =>
    gemini.requestsOf(GeminiRoute.GenerateContent).map(({ headers }) => String(headers['x-goog-api-key']))
  const setSwitch = async (on: boolean): Promise<void> => {
    await database.serviceKeyUser.deleteMany({ where: { userId: ANN.id } })
    if (on) await database.serviceKeyUser.create({ data: { userId: ANN.id, enabledAt: now } })
  }
  const queueAnswers = (): void => {
    for (const answer of KEPT) gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
  }

  beforeAll(async () => {
    await gemini.start()
    const test = await createTestDatabase('service_keys_for_a_user')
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
    await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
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
    const accountKeys = new PrismaApiKeyRepository(database)
    await new ApiKeys(accountKeys, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(
      ANN.id,
      'gemini',
      OWN_KEY
    )
    serviceKeys = new PrismaServiceKeyRepository(database)
    await new ServiceKeys(serviceKeys, new FakeCipher(), keysAre(), clock, () => SERVICE_KEY_ID).add({
      provider: 'gemini',
      label: 'service',
      key: SERVICE_KEY,
      cap: 100
    })
    const log = createLogger({ service: 'runner', level: 'silent' })
    pool = new ServiceKeyPool(serviceKeys, new FakeCipher(), clock, log, () => Promise.resolve(30))
    const users = new UserKeys(
      accountKeys,
      new FakeCipher(),
      new RecordingNotifier(),
      new MemoryBotKeys(),
      new PrismaServiceKeySwitch(database)
    )
    stage = new WritingStage(
      runs,
      bots,
      new RunKeys(users, pool, (provider, use) => keyedFetch(pool, provider, undefined, use)),
      new GeminiModels({ apiUrl: gemini.url, model: 'gemini-test', fallbackModel: undefined }, log, clock),
      new PrismaItemStore(database, clock),
      new PrismaWrittenPostRepository(database),
      NO_FIXED_ITEM_SOURCES,
      new PrismaFixedItemRecords(database, clock),
      clock,
      newId,
      log,
      OPEN_TOPIC_GATE
    )
    expect(new MemoryFixedItemRecords()).toBeDefined()
  })

  afterAll(async () => {
    await gemini.stop()
    await database.$disconnect()
    await drop()
  })

  it("sends the requests with the user's own key while the switch is off", async () => {
    queueAnswers()

    await stage.handle(await searchedRun('https://example.com/own'), 1)

    expect(new Set(sentWith())).toEqual(new Set([OWN_KEY]))
    expect(await serviceKeys.usageOf(SERVICE_KEY_ID, '2026-12-12')).toMatchObject({ requests: 0 })
  })

  it("sends them with the service's key once an admin put the user on it, counts them as the bots', and uses none of the user's", async () => {
    await setSwitch(true)
    const before = sentWith().length
    queueAnswers()

    const runId = await searchedRun('https://example.com/service')
    await stage.handle(runId, 1)

    const used = await serviceKeys.usageOf(SERVICE_KEY_ID, '2026-12-12')
    expect(new Set(sentWith().slice(before))).toEqual(new Set([SERVICE_KEY]))
    expect(used.requests).toBeGreaterThan(0)
    expect(used.botRequests).toBe(used.requests)
    expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({ state: 'writing' })
    expect(await database.run.findUnique({ where: { id: runId } })).not.toMatchObject({ state: 'failed' })
    // No answer, log line or record of the run holds the key
    expect(JSON.stringify(await database.run.findMany())).not.toContain(SERVICE_KEY)
  })

  it("fails with the reason when no key of the service has room left, and never goes on with the user's own key", async () => {
    await database.serviceKey.update({ where: { id: SERVICE_KEY_ID }, data: { cap: 1 } })
    const before = sentWith().length
    queueAnswers()

    const runId = await searchedRun('https://example.com/spent')
    await stage.handle(runId, 1)

    const run = await database.run.findUniqueOrThrow({ where: { id: runId } })
    expect(run).toMatchObject({ state: 'failed', stages: { writing: { state: 'failed' } } })
    expect(JSON.stringify(run.stages)).toMatch(/no key of gemini with room left/)
    expect(sentWith().slice(before)).not.toContain(OWN_KEY)
    expect(JSON.stringify(run.stages)).not.toContain(SERVICE_KEY)
  })

  it("goes back to the user's own key when the switch is turned off", async () => {
    await setSwitch(false)
    const before = sentWith().length
    queueAnswers()

    await stage.handle(await searchedRun('https://example.com/back'), 1)

    expect(new Set(sentWith().slice(before))).toEqual(new Set([OWN_KEY]))
  })
})
