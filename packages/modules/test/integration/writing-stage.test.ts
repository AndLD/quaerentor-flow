import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { MemoryFixedItemRecords } from '../support/writing/fakes/memory-fixed-item-records.js'
import { keysAre } from '../support/key-check.js'
import { STAGE } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../src/accounts/index.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { WritingStage } from '../../src/writing/application/writing-stage.js'
import { Writings } from '../../src/writing/application/writings.js'
import { GeminiModels } from '../../src/writing/infrastructure/gemini-models.js'
import { PrismaFixedItemRecords } from '../../src/writing/infrastructure/prisma-fixed-item-records.js'
import { PrismaItemStore } from '../../src/writing/infrastructure/prisma-item-store.js'
import { PrismaWrittenPostRepository } from '../../src/writing/infrastructure/prisma-written-post-repository.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createGeminiStub, geminiAnswer, GeminiRoute } from '../support/search/stubs/replay-stub.js'
import { createTestDatabase } from './support/test-database.js'
import { aFilledFixedItem } from '../support/writing/builders/fixed-item.js'
import { NO_FIXED_ITEM_SOURCES } from '../support/writing/fakes/no-fixed-item-sources.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { runKeysOf } from '../support/run-keys.js'
import { OPEN_TOPIC_GATE } from '../support/open-topic-gate.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const ENGLISH_BOT_ID = '00000000-0000-4000-8000-0000000000b2'
const PREVIEW_BOT_ID = '00000000-0000-4000-8000-0000000000b3'
const MODES_BOT_ID = '00000000-0000-4000-8000-0000000000b4'
const LIMITED_BOT_ID = '00000000-0000-4000-8000-0000000000b5'
const KEY = `AIza${'k'.repeat(35)}`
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

/** The two answers of the check of an English bot's post: the texts translated, then read again as clean. */
const ENGLISH_CHECK = [
  {
    texts: [
      { ref: 't1', problems: ['Ukrainian'], corrected: 'The bank kept its rate', inLanguage: false },
      { ref: 't2', problems: ['Ukrainian'], corrected: 'Have a good day', inLanguage: false }
    ]
  },
  {
    texts: [
      { ref: 't1', problems: [], corrected: null, inLanguage: true },
      { ref: 't2', problems: [], corrected: null, inLanguage: true }
    ]
  }
]

describe('the writing stage against the stub of the model', () => {
  const gemini = createGeminiStub()
  let database: Database
  let drop: () => Promise<void>
  let runs: Runs
  let stage: WritingStage
  let posts: PrismaWrittenPostRepository
  let bots: Bots
  let nextBotId = BOT_ID
  let records: PrismaFixedItemRecords

  /** A run of the bot at the writing stage, whose search found the candidate `link`. */
  async function searchedRun(link: string, botId = BOT_ID, preview = false, channelTest?: string): Promise<string> {
    const started = await (channelTest === undefined
      ? preview
        ? runs.preview(ANN, botId)
        : runs.runNow(ANN, botId)
      : runs.testChannel(ANN, botId, channelTest))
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

  beforeAll(async () => {
    await gemini.start()
    const test = await createTestDatabase('writing_stage')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    const queue = new InMemoryJobQueue()
    bots = new Bots(new PrismaBotRepository(database), new BotSchedules(queue), clock, () => nextBotId, largeLimits())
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
    const keys = new PrismaApiKeyRepository(database)
    await new ApiKeys(keys, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(ANN.id, 'gemini', KEY)
    const log = createLogger({ service: 'runner', level: 'silent' })
    posts = new PrismaWrittenPostRepository(database)
    records = new PrismaFixedItemRecords(database, clock)
    stage = new WritingStage(
      runs,
      bots,
      runKeysOf(new UserKeys(keys, new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())),
      new GeminiModels({ apiUrl: gemini.url, model: 'gemini-test', fallbackModel: undefined }, log, clock),
      new PrismaItemStore(database, clock),
      posts,
      NO_FIXED_ITEM_SOURCES,
      records,
      clock,
      newId,
      log,
      OPEN_TOPIC_GATE
    )
  })

  afterAll(async () => {
    await gemini.stop()
    await database.$disconnect()
    await drop()
  })

  it('writes a post for each live channel alone, and a channel test for the channel it was pressed for, taking no news', async () => {
    nextBotId = MODES_BOT_ID
    const [main] = ownerConfiguration.destinations
    if (main === undefined) throw new Error('the configuration has a destination')
    const channel = (id: string, address: string, mode: 'live' | 'test' | 'off'): typeof main => ({
      ...main,
      id,
      channel: address,
      mode
    })
    await bots.create(ANN, {
      name: 'Modes',
      configuration: {
        ...ownerConfiguration,
        destinations: [
          channel('live', '@news_live', 'live'),
          channel('test', '@news_test', 'test'),
          channel('off', '@news_off', 'off')
        ]
      }
    })
    for (const answer of KEPT) gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    const test = await searchedRun('https://example.com/modes', MODES_BOT_ID, false, 'test')

    await stage.handle(test, 1)

    const written = new Writings(posts, new MemoryFixedItemRecords())
    expect((await written.postsOf(test)).map(({ destinationId }) => destinationId)).toEqual(['test'])
    expect(await database.item.count({ where: { runId: test } })).toBe(0)
    // It goes on to the publishing stage, which sends the post to the test channel, and stays a run of its own kind
    expect(await database.run.findUnique({ where: { id: test } })).toMatchObject({
      state: 'writing',
      trigger: 'channel_test',
      destinationId: 'test'
    })

    await database.run.update({ where: { id: test }, data: { state: 'published' } })
    now = new Date(now.getTime() + 3 * 3_600_000)
    for (const answer of KEPT) gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    // The same news: the test post took none of it
    const scheduled = await searchedRun('https://example.com/modes', MODES_BOT_ID)

    await stage.handle(scheduled, 1)

    expect((await written.postsOf(scheduled)).map(({ destinationId }) => destinationId)).toEqual(['live'])
    expect(await database.item.count({ where: { runId: scheduled } })).toBe(1)
  })

  it('writes the date of the post in English for a bot whose language is English (I-48)', async () => {
    nextBotId = ENGLISH_BOT_ID
    await bots.create(ANN, { name: 'English news', configuration: { ...ownerConfiguration, language: 'en' } })
    // The candidate's title and the footer's line are in Ukrainian, so the check translates them for an English bot (I-86)
    for (const answer of [...KEPT.slice(0, -1), ...ENGLISH_CHECK]) {
      gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    }
    const runId = await searchedRun('https://example.com/english', ENGLISH_BOT_ID)

    await stage.handle(runId, 1)

    const [post] = await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId)
    expect(JSON.stringify(post?.blocks)).toMatch(/12 DECEMBER|12 December/)
    expect(JSON.stringify(post?.blocks)).not.toMatch(/грудня|ГРУДНЯ/)
    expect(JSON.stringify(post?.blocks)).toContain('The bank kept its rate')
  })

  it('ends a preview as previewed, keeps none of its news, and leaves its news to the next run', async () => {
    nextBotId = PREVIEW_BOT_ID
    await bots.create(ANN, { name: 'Previewed news', configuration: ownerConfiguration })
    for (const answer of [...KEPT, ...KEPT]) gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    const preview = await searchedRun('https://example.com/preview', PREVIEW_BOT_ID, true)

    await stage.handle(preview, 1)

    expect(await database.run.findUnique({ where: { id: preview } })).toMatchObject({
      state: 'previewed',
      trigger: 'preview'
    })
    const [post] = await new Writings(posts, new MemoryFixedItemRecords()).postsOf(preview)
    expect(JSON.stringify(post?.blocks)).toContain('15,5')
    expect(post?.generatedText).toBeUndefined()
    expect(await database.item.count({ where: { runId: preview } })).toBe(0)

    const previewed = await database.run.findUniqueOrThrow({ where: { id: preview } })
    now = new Date(now.getTime() + 3 * 3_600_000)
    const next = await searchedRun('https://example.com/preview', PREVIEW_BOT_ID)
    const run = await database.run.findUniqueOrThrow({ where: { id: next } })
    // The preview covered no window, so the next run looks at its news again, and takes it
    expect(run.windowFrom?.getTime()).toBeLessThan(previewed.windowTo?.getTime() ?? 0)
    await stage.handle(next, 1)
    expect(await database.item.count({ where: { runId: next } })).toBe(1)
  })

  it("keeps the run's story and the post of its destination, and a later run does not take the same link again", async () => {
    for (const answer of KEPT) gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    const first = await searchedRun('https://example.com/rate')

    await stage.handle(first, 1)

    const [post] = await new Writings(posts, new MemoryFixedItemRecords()).postsOf(first)
    expect(post).toMatchObject({ destinationId: 'main', botId: BOT_ID, generatedText: 'Гарного вам дня' })
    expect(JSON.stringify(post?.blocks)).toContain('15,5')
    expect(await database.item.count({ where: { runId: first } })).toBe(1)
    expect(gemini.requestsOf(GeminiRoute.GenerateContent)[0]?.headers['x-goog-api-key']).toBe(KEY)
    expect(await posts.lastGeneratedTexts(BOT_ID, 'main', 5)).toEqual(['Гарного вам дня'])

    await database.run.update({ where: { id: first }, data: { state: 'published' } })
    now = new Date(now.getTime() + 3 * 3_600_000)
    const second = await searchedRun('https://www.example.com/rate/')
    await stage.handle(second, 1)

    expect(await database.run.findUnique({ where: { id: second } })).toMatchObject({ state: 'rejected' })
    expect(await new Writings(posts, new MemoryFixedItemRecords()).postsOf(second)).toEqual([])
  })

  it("lists the most important items of a topic up to the topic's limit, and the other topics take what it leaves (I-189)", async () => {
    nextBotId = LIMITED_BOT_ID
    await bots.create(ANN, {
      name: 'Limited topic',
      configuration: {
        ...ownerConfiguration,
        itemLimit: 2,
        topics: ownerConfiguration.topics.map((topic) => (topic.id === 'economy' ? { ...topic, itemLimit: 1 } : topic))
      }
    })
    const started = await runs.runNow(ANN, LIMITED_BOT_ID)
    const runId = started.ok ? started.value.id : ''
    await runs.begin(runId, STAGE.Search)
    const found = (link: string, title: string, topicId: string): Parameters<Runs['recordCandidates']>[1][number] => ({
      topicId,
      query: 'курс',
      title,
      link,
      source: 'example.com',
      summary: title,
      publishedAt: new Date(now.getTime() - 3_600_000),
      foundBy: ['tavily'],
      fate: 'found'
    })
    await runs.recordCandidates(runId, [
      found('https://example.com/e1', 'Economyfirst', 'economy'),
      found('https://example.com/e2', 'Economysecond', 'economy'),
      found('https://example.com/en1', 'Energyfirst', 'energy')
    ])
    await runs.complete(runId, STAGE.Search)
    const keep = (ref: string, topicId: string, importance: number): Record<string, unknown> => ({
      ref,
      verdict: 'keep',
      topicId,
      partId: null,
      importance,
      excludedGroup: null
    })
    const answers = [
      { items: [keep('c1', 'economy', 5), keep('c2', 'economy', 4), keep('c3', 'energy', 1)] },
      {
        events: [
          { refs: ['n1'], storedRef: null },
          { refs: ['n2'], storedRef: null },
          { refs: ['n3'], storedRef: null }
        ]
      },
      {
        items: [
          { ref: 'i1', emoji: '💵', numbers: [], dates: [] },
          { ref: 'i2', emoji: '⚡', numbers: [], dates: [] }
        ],
        summary: null
      },
      { text: 'Гарного вам дня' },
      {
        texts: [
          { ref: 't1', problems: [], corrected: null, inLanguage: true },
          { ref: 't2', problems: [], corrected: null, inLanguage: true },
          { ref: 't3', problems: [], corrected: null, inLanguage: true }
        ]
      }
    ]
    for (const answer of answers) gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))

    await stage.handle(runId, 1)

    const [post] = await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId)
    const written = JSON.stringify(post?.blocks)
    expect(written).toContain('Economyfirst')
    expect(written).toContain('Energyfirst')
    expect(written).not.toContain('Economysecond')
  })

  it('asks again for a malformed answer, and fails the stage when every answer is malformed', async () => {
    await database.run.updateMany({
      where: { state: { in: ['queued', 'searching', 'writing'] } },
      data: { state: 'published' }
    })
    now = new Date(now.getTime() + 3 * 3_600_000)
    const runId = await searchedRun('https://example.com/another')
    const before = gemini.requestsOf(GeminiRoute.GenerateContent).length
    for (let answer = 0; answer < 10; answer += 1) {
      gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer({ items: [{ ref: 'c9', verdict: 'nonsense' }] }))
    }

    await stage.handle(runId, 1)

    expect(gemini.requestsOf(GeminiRoute.GenerateContent).length - before).toBeGreaterThan(1)
    const run = await database.run.findUnique({ where: { id: runId } })
    expect(run).toMatchObject({ state: 'failed', stages: { writing: { state: 'failed' } } })
  })

  it("keeps a story of a topic's part and a post with its media, and reads them back", async () => {
    const store = new PrismaItemStore(database, clock)
    const runId = await searchedRun('https://example.com/part')
    const item = {
      id: newId(),
      runId,
      title: 'Київ',
      link: 'https://example.com/kyiv',
      source: 'example.com',
      summary: 'Місто',
      publishedAt: now,
      placement: { topicId: 'local', partId: 'cities' },
      importance: 3,
      state: 'taken' as const
    }
    await store.forRun(BOT_ID, runId).addRun([item])
    const later = store.forRun(BOT_ID, newId())
    await posts.save({
      runId,
      destinationId: 'main',
      botId: BOT_ID,
      blocks: [],
      media: { kind: 'photo', url: 'https://example.com/a.jpg' },
      createdAt: now
    })

    expect(await later.storedLinks(['example.com/kyiv'])).toEqual(new Set(['example.com/kyiv']))
    expect((await later.publishedSince(now)).find((story) => story.id === item.id)).toMatchObject({
      placement: { topicId: 'local', partId: 'cities' },
      foundBy: []
    })
    expect(await posts.ofRun(runId)).toEqual([
      expect.objectContaining({ media: { kind: 'photo', url: 'https://example.com/a.jpg' } })
    ])
  })

  it('keeps what a run made of each fixed item, filled or left out, and reads it back by run', async () => {
    const runId = newId()
    const filled = aFilledFixedItem()
    const failed = { itemId: 'losses', reason: 'the search found nothing' }

    await records.save({ runId, botId: BOT_ID }, { filled })
    await records.save({ runId, botId: BOT_ID }, { failed })
    await records.save({ runId: newId(), botId: BOT_ID }, { failed: { itemId: 'losses', reason: 'another run' } })
    await records.save({ runId, botId: BOT_ID }, { failed: { itemId: 'nbu-rates', reason: 'a second record' } })

    expect(await records.ofRun(runId)).toEqual(
      new Map([
        ['nbu-rates', { filled }],
        ['losses', { failed }]
      ])
    )
    expect(await records.ofRun(newId())).toEqual(new Map())
  })
})
