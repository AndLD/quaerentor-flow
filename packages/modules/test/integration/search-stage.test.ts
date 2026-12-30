import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { keysAre } from '../support/key-check.js'
import type { BotConfiguration, Source } from '@quaerentor/contracts'
import { RUN_TRIGGER, STAGE } from '@quaerentor/kernel'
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
import { SearchStage } from '../../src/search/application/search-stage.js'
import { HttpSearchers } from '../../src/search/infrastructure/http-searchers.js'
import { doorOf } from '../support/search/test-door.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { NO_OUTLETS, stubFeedReader } from '../support/search/no-outlets.js'
import { createOutletFeedStub, createTavilyStub, TavilyRoute } from '../support/search/stubs/replay-stub.js'
import { createTestDatabase } from './support/test-database.js'
import { BotSources } from '../../src/search/application/bot-sources.js'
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
const KEY = `tvly-${'k'.repeat(32)}`
/** After the items of the recorded answers, which a week's window holds. */
const at = new Date('2026-12-02T12:00:00Z')

const secure = (url: string): string => url.replace('http:', 'https:')

describe('the search stage against the stub servers of the sources', () => {
  const tavily = createTavilyStub()
  const feeds = createOutletFeedStub()
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    await tavily.start()
    await feeds.start()
    const test = await createTestDatabase('search_stage')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, at)
  })

  afterAll(async () => {
    await tavily.stop()
    await feeds.stop()
    await database.$disconnect()
    await drop()
  })

  it("records the candidates of the bot's sources with the sources that found them, and hands the run to the writing", async () => {
    const [tavilySource, googleSource, rssSource] = ownerConfiguration.sources.sources as [Source, Source, Source]
    const configuration: BotConfiguration = {
      ...ownerConfiguration,
      lookBackHours: 168,
      sources: {
        ...ownerConfiguration.sources,
        sources: [
          { ...tavilySource, enabled: true },
          { ...googleSource, enabled: false },
          {
            ...(rssSource as Extract<Source, { kind: 'rss' }>),
            enabled: true,
            // A bot's feeds are HTTPS (I-49); the test's reader asks the plain stub for them
            feeds: [
              { domain: 'outlet.example', url: `${secure(feeds.url)}/rss/` },
              { domain: 'gone.example', url: `${secure(feeds.url)}/gone.xml` }
            ]
          }
        ]
      }
    }
    const queue = new InMemoryJobQueue()
    const clock = { now: () => at }
    const bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(queue),
      clock,
      () => BOT_ID,
      largeLimits()
    )
    await bots.create(ANN, { name: 'News', configuration })
    const runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      queue,
      clock,
      () => '00000000-0000-4000-8000-0000000000c1',
      { pauseAfterFailures: 3 },
      largeLimits(),
      new RecordingNotifier()
    )
    const keys = new PrismaApiKeyRepository(database)
    await new ApiKeys(keys, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(ANN.id, 'tavily', KEY)
    const log = createLogger({ service: 'runner', level: 'silent' })
    const stage = new SearchStage(
      runs,
      bots,
      new BotSources(
        runKeysOf(new UserKeys(keys, new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())),
        new HttpSearchers(
          tavily.url,
          { read: (address) => stubFeedReader.read(address.replace('https:', 'http:')) },
          doorOf({ read: (address) => stubFeedReader.read(address.replace('https:', 'http:')) }),
          log
        ),
        NO_OUTLETS,
        log
      ),
      new RecordingNotifier(),
      OPEN_TOPIC_GATE
    )
    tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })
    const started = await runs.runNow(ANN, BOT_ID)
    const runId = started.ok ? started.value.id : ''

    await stage.handle(runId, false)

    const candidates = await runs.candidatesOf(runId)
    expect(candidates.length).toBeGreaterThan(0)
    expect(new Set(candidates.flatMap((candidate) => candidate.foundBy))).toEqual(
      new Set(['tavily', 'rss:outlet.example'])
    )
    expect(candidates.every((candidate) => candidate.publishedAt >= new Date(at.getTime() - 168 * 3_600_000))).toBe(
      true
    )
    expect(tavily.requestsOf(TavilyRoute.Search)[0]?.headers['authorization']).toBe(`Bearer ${KEY}`)
    expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({
      state: 'searching',
      stages: { search: { state: 'done', attempts: 1 }, writing: { state: 'waiting' } }
    })
    expect(STAGE.Writing).toBe('writing')
    expect(RUN_TRIGGER.Manual).toBe((await runs.list(ANN, BOT_ID)).ok && 'manual')
  })
})
