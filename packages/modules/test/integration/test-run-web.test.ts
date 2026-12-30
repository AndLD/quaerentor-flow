import type { BotConfiguration, Source } from '@quaerentor/contracts'
import { SOURCE_KIND } from '@quaerentor/contracts'
import { createUser } from '../support/accounts/create-user.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotDrafts, Bots } from '../../src/bots/index.js'
import { PrismaBotDraftRepository } from '../../src/bots/infrastructure/prisma-bot-draft-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { RunReports } from '../../src/publishing/application/run-reports.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { DEFAULT_TEST_RUN_LIMITS, Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { BotSources } from '../../src/search/application/bot-sources.js'
import { SearchStage } from '../../src/search/application/search-stage.js'
import { HttpSearchers } from '../../src/search/infrastructure/http-searchers.js'
import { doorOf } from '../support/search/test-door.js'
import { RunKeys, SERVICE_KEY_HELD } from '../../src/service-keys/index.js'
import { TestMode } from '../../src/test-mode/application/test-mode.js'
import type { TestModeRepository } from '../../src/test-mode/application/test-mode-repository.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { NO_OUTLETS, stubFeedReader } from '../support/search/no-outlets.js'
import { createTavilyStub, TavilyRoute } from '../support/search/stubs/replay-stub.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { OPEN_TOPIC_GATE } from '../support/open-topic-gate.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-02T12:00:00Z')

describe("a test run of a bot with Tavily among its own sources, on the service's key (I-141)", () => {
  const tavily = createTavilyStub()
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    await tavily.start()
    const test = await createTestDatabase('test_run_web')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, at)
  })

  afterAll(async () => {
    await tavily.stop()
    await database.$disconnect()
    await drop()
  })

  it('counts as a wider run, and past the limit searches without Tavily and says so', async () => {
    const [tavilySource, googleSource] = ownerConfiguration.sources.sources as [Source, Source]
    const configuration: BotConfiguration = {
      ...ownerConfiguration,
      sources: {
        ...ownerConfiguration.sources,
        sources: [
          { ...tavilySource, enabled: true },
          { ...googleSource, enabled: false }
        ]
      }
    }
    expect(tavilySource.kind).toBe(SOURCE_KIND.Tavily)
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
    let made = 0
    const runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      queue,
      clock,
      () => `00000000-0000-4000-8000-0000000000c${String(++made)}`,
      { pauseAfterFailures: 3, testRuns: { ...DEFAULT_TEST_RUN_LIMITS, widerPerUser: 1 } },
      largeLimits(),
      new RecordingNotifier()
    )
    const hasRoom = (): Promise<boolean> => Promise.resolve(true)
    const mode = new TestMode(
      {
        residenceOf: () => Promise.resolve(true),
        isClosed: () => Promise.resolve(false)
      } as unknown as TestModeRepository,
      runs,
      { hasRoom },
      bots,
      new BotDrafts(new PrismaBotRepository(database), new PrismaBotDraftRepository(database), bots, clock),
      {
        find: () => Promise.resolve({ refused: false, kind: null, topic: null, reported: false }),
        countSince: () => Promise.resolve(0),
        report: () => Promise.resolve()
      },
      (address) => address,
      clock,
      { isOn: () => Promise.resolve(false) }
    )
    const log = createLogger({ service: 'runner', level: 'silent' })
    const stage = new SearchStage(
      runs,
      bots,
      new BotSources(
        new RunKeys(
          { open: () => Promise.reject(new Error("a test run never opens a user's key")) },
          { hasRoom },
          () => (input, init) => fetch(input, init)
        ),
        new HttpSearchers(tavily.url, doorOf(stubFeedReader, undefined, tavily.url), log),
        NO_OUTLETS,
        log
      ),
      new RecordingNotifier(),
      OPEN_TOPIC_GATE
    )
    const reports = new RunReports(
      runs,
      bots,
      { postsOf: () => Promise.resolve([]), leftOutOf: () => Promise.resolve([]) } as never,
      { ofRun: () => Promise.resolve([]) } as never
    )
    const testRun = async (): Promise<{ id: string; wider: boolean; searches: number }> => {
      const before = tavily.requestsOf(TavilyRoute.Search).length
      const started = await mode.start(ANN, BOT_ID, 'Europe/Kyiv', undefined)
      if (!started.ok) throw new Error(started.error.failure)
      await stage.handle(started.value.id, false)
      // The run ends, so that the next one of the bot can start
      await database.run.update({ where: { id: started.value.id }, data: { state: 'previewed' } })
      return {
        id: started.value.id,
        wider: started.value.wider === true,
        searches: tavily.requestsOf(TavilyRoute.Search).length - before
      }
    }
    for (let reply = 0; reply < 20; reply += 1) {
      tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-news.json' })
    }

    const first = await testRun()
    expect(first.wider).toBe(true)
    expect(first.searches).toBeGreaterThan(0)
    expect(tavily.requestsOf(TavilyRoute.Search)[0]?.headers['authorization']).toBe(`Bearer ${SERVICE_KEY_HELD}`)
    expect((await runs.testUsage(ANN.id)).widerLeft).toBe(0)
    expect((await reports.of(ANN, BOT_ID, first.id))?.problems.webLeftOut).toBeUndefined()

    const second = await testRun()
    expect(second.wider).toBe(false)
    expect(second.searches).toBe(0)
    expect((await reports.of(ANN, BOT_ID, second.id))?.problems.webLeftOut).toBe(true)
  })
})
