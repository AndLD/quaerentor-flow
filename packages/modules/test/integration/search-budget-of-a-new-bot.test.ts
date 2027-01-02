import { type BotConfiguration, googleNewsSourceOf, type Source } from '@quaerentor/contracts'
import { UserKeys } from '../../src/accounts/index.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import type { StoredBot } from '../../src/bots/application/stored-bot.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { BotSources } from '../../src/search/application/bot-sources.js'
import { SearchStage } from '../../src/search/application/search-stage.js'
import { HttpSearchers } from '../../src/search/infrastructure/http-searchers.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { OPEN_TOPIC_GATE } from '../support/open-topic-gate.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { runKeysOf } from '../support/run-keys.js'
import { NO_OUTLETS } from '../support/search/no-outlets.js'
import { doorOf } from '../support/search/test-door.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const RUN_ID = '00000000-0000-4000-8000-0000000000c1'
const at = new Date('2026-12-02T12:00:00Z')

/** The queries of a bot that was made from an idea: several, in two topics. */
const QUERIES = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf']

const feedOf = (query: string): string =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>${query}</title><item><title>News of ${query} - Outlet</title><link>https://news.google.com/rss/articles/${query}</link><pubDate>Tue, 01 Dec 2026 12:30:00 GMT</pubDate><source url="https://outlet.example">Outlet</source></item></channel></rss>`

/** The criteria of an idea's bot: the queries of the owner's configuration replaced by `QUERIES`, and no source of its own. */
const criteria = (sources: Source[]): BotConfiguration => {
  const [first, second] = ownerConfiguration.topics
  const topics = [first, second].flatMap((topic) => (topic === undefined ? [] : [{ ...topic, fixedItems: [] }]))
  return {
    ...ownerConfiguration,
    lookBackHours: 168,
    topics,
    include: topics.map(({ id }, index) => ({
      topicId: id,
      words: ['word'],
      queries: index === 0 ? QUERIES.slice(0, 4) : QUERIES.slice(4)
    })),
    sources: { ...ownerConfiguration.sources, sources }
  }
}

describe('the first run of a bot whose search services came with its start (I-256)', () => {
  const asked: string[] = []
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('search_budget')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    asked.length = 0
  })

  /** Runs the search stage of the bot once, as the runner does, and gives the queries that its candidates were found by and what the run recorded of the sources. */
  async function firstRun(
    make: (bots: Bots, repository: PrismaBotRepository) => Promise<unknown>
  ): Promise<{ queries: string[]; search: unknown; budgets: number[] }> {
    const queue = new InMemoryJobQueue()
    const clock = { now: () => at }
    const repository = new PrismaBotRepository(database)
    const bots = new Bots(repository, new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
    await make(bots, repository)
    const runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      queue,
      clock,
      () => RUN_ID,
      { pauseAfterFailures: 3 },
      largeLimits(),
      new RecordingNotifier()
    )
    const log = createLogger({ service: 'runner', level: 'silent' })
    const reader = {
      read: (address: string): Promise<string> => {
        const query = (new URL(address).searchParams.get('q') ?? '').split(' ')[0] as string
        asked.push(query)
        return Promise.resolve(feedOf(query))
      }
    }
    const stage = new SearchStage(
      runs,
      bots,
      new BotSources(
        runKeysOf(
          new UserKeys(
            new PrismaApiKeyRepository(database),
            new FakeCipher(),
            new RecordingNotifier(),
            new MemoryBotKeys()
          )
        ),
        new HttpSearchers('https://tavily.invalid', doorOf(reader), log),
        NO_OUTLETS,
        log
      ),
      new RecordingNotifier(),
      OPEN_TOPIC_GATE
    )
    const started = await runs.runNow(ANN, BOT_ID)
    const runId = started.ok ? started.value.id : ''
    await stage.handle(runId, false)
    const found = await runs.candidatesOf(runId)
    const stored = await database.run.findUnique({ where: { id: runId } })
    const kept = await repository.configurationOf(BOT_ID, 1)
    await database.run.deleteMany()
    await database.bot.deleteMany()
    return {
      queries: [...new Set(found.map(({ query }) => query))].sort(),
      search: (stored?.stages as { search?: { state?: string } } | null)?.search?.state,
      budgets: (kept?.sources.sources ?? []).flatMap((source) =>
        'searchesPerRun' in source ? [source.searchesPerRun] : []
      )
    }
  }

  it('searches with each of the queries of a bot made from an idea, whose request names no source', async () => {
    const run = await firstRun((bots) => bots.create(ANN, { name: 'Idea', configuration: criteria([]) }))

    expect(run.search).toBe('done')
    expect(run.queries).toEqual([...QUERIES].sort())
    expect([...new Set(asked)].sort()).toEqual([...QUERIES].sort())
    // The API saved it with the room for all its queries
    expect(run.budgets).toEqual([QUERIES.length, QUERIES.length])
  })

  it('searches with each of the queries of a bot stored with the budget of a new one, as the bots made before this fix are', async () => {
    const stored: Source[] = [googleNewsSourceOf('uk')]
    const run = await firstRun((_bots, repository) => {
      const bot: StoredBot = {
        id: BOT_ID,
        userId: ANN.id,
        name: 'Made before',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: criteria(stored),
        tokens: [],
        createdAt: at,
        updatedAt: at
      }
      return repository.create(bot, 'unlimited')
    })

    expect(run.search).toBe('done')
    expect(run.queries).toEqual([...QUERIES].sort())
    expect([...new Set(asked)].sort()).toEqual([...QUERIES].sort())
    // What is stored is as it was: the run mends what it reads, and writes nothing
    expect(run.budgets).toEqual([1])
  })
})
