import { SUPPORT_TASK, supportQueue } from '@quaerentor/contracts'
import { INCIDENT_SOURCE, type JobQueue, type Logger, OWN_FAULT, RUN_TRIGGER, STAGE } from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Runs, stageFailureOf } from '../../src/runs/index.js'
import { Incidents } from '../../src/support/application/incidents.js'
import type { IncidentStore } from '../../src/support/application/incident-store.js'
import { watchDeadLettersOf } from '../../src/support/infrastructure/incident-composition.js'
import { IncidentQueueReporter } from '../../src/support/infrastructure/incident-queue-reporter.js'
import { PrismaIncidentStore } from '../../src/support/infrastructure/prisma-incident-store.js'
import { IncidentsConsumer } from '../../src/support/interfaces/incidents.consumer.js'
import { MemoryBots } from '../support/memory-bots.js'
import { MemoryRuns } from '../support/memory-runs.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  access: 'active' as const,
  googleOff: false,
  onboardingDone: false,
  tourDone: false,
  eraseAt: null,
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const log: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

/** Lets the reporter's send, which nothing waits for, reach the queue. */
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('each source of incidents, from the module that tells of it to the store (task 18.3)', () => {
  let database: Database
  let drop: () => Promise<void>
  let now = new Date(Date.UTC(2027, 0, 10, 12, 0))
  const clock = { now: (): Date => now }
  let ids = 0
  const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

  /** The API's side: the queue, its consumer and the store; the runner's side: the runs on memory, which tell by the reporter. */
  async function setUp(options: { store?: IncidentStore; queue?: JobQueue } = {}): Promise<{
    queue: InMemoryJobQueue
    runs: Runs
    repository: MemoryRuns
  }> {
    const queue = new InMemoryJobQueue()
    const reporter = new IncidentQueueReporter(options.queue ?? queue, log)
    watchDeadLettersOf(queue, reporter)
    const incidents = new Incidents(options.store ?? new PrismaIncidentStore(database), clock, new RecordingNotifier())
    await new IncidentsConsumer(queue, incidents, log).onApplicationBootstrap()
    const bots = new Bots(new MemoryBots(), new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
    await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    const repository = new MemoryRuns()
    const runs = new Runs(
      repository,
      bots,
      queue,
      clock,
      newId,
      { pauseAfterFailures: 3 },
      largeLimits(),
      new RecordingNotifier(),
      reporter
    )
    return { queue, runs, repository }
  }

  async function searching(runs: Runs, repository: MemoryRuns): Promise<string> {
    await runs.startScheduled(BOT_ID)
    const id = [...repository.runs.keys()].at(-1) ?? ''
    await runs.begin(id, STAGE.Search)
    return id
  }

  /** The incidents with the users and bots they hit, in the order of their sources. */
  const stored = (): Promise<unknown[]> =>
    database.incident.findMany({
      orderBy: { source: 'asc' },
      select: { source: true, kind: true, place: true, count: true, hits: { select: { userId: true, botId: true } } }
    })

  beforeAll(async () => {
    const test = await createTestDatabase('incident_sources')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await database.user.create({
      data: { id: ANN.id, email: ANN.email, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: now }
    })
    await database.bot.create({
      data: { id: BOT_ID, userId: ANN.id, name: 'News', state: 'active', version: 1, createdAt: now, updatedAt: now }
    })
  })

  beforeEach(async () => {
    await database.incident.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('records a failed stage and a run that broke off, each with the user and the bot it hit', async () => {
    const { queue, runs, repository } = await setUp()
    await runs.fail(await searching(runs, repository), STAGE.Search, 'x', undefined, stageFailureOf(new TypeError('x')))
    const run = { source: INCIDENT_SOURCE.Run, kind: 'stopped_without_ending' } as const
    await runs.fail(await searching(runs, repository), STAGE.Search, 'broke off', undefined, run)
    await settled()
    await queue.runPending()

    await expect(stored()).resolves.toEqual([
      {
        source: 'run',
        kind: 'stopped_without_ending',
        place: 'search',
        count: 1,
        hits: [{ userId: ANN.id, botId: BOT_ID }]
      },
      { source: 'stage', kind: 'TypeError', place: 'search', count: 1, hits: [{ userId: ANN.id, botId: BOT_ID }] }
    ])
  })

  it('records a dead letter of a queue by the class of its error', async () => {
    const { queue } = await setUp()
    const failing = { name: 'a-queue', parse: (value: unknown) => value }
    await queue.consume(failing, () => Promise.reject(new RangeError('out of range')))
    await queue.send(failing, {}, { id: 'one' })
    await queue.runPending()
    await settled()
    await queue.runPending()

    await expect(stored()).resolves.toEqual([
      { source: 'job', kind: 'RangeError', place: 'a-queue', count: 1, hits: [] }
    ])
  })

  it('records runs that found nothing three times in a row, and items that fell below the average', async () => {
    const { queue, runs, repository } = await setUp()
    for (let run = 0; run < 3; run += 1) {
      const id = await searching(runs, repository)
      await runs.complete(id, STAGE.Search)
      now = new Date(now.getTime() + 60 * 60 * 1000)
    }
    const bot = { botId: BOT_ID, userId: ANN.id, trigger: RUN_TRIGGER.Scheduled }
    await runs.watchFound(bot)
    repository.candidates.set([...repository.runs.keys()][0] ?? '', Array.from({ length: 30 }) as never)
    repository.candidates.set([...repository.runs.keys()][1] ?? '', Array.from({ length: 30 }) as never)
    const later = await searching(runs, repository)
    repository.candidates.set(later, Array.from({ length: 30 }) as never)
    await runs.complete(later, STAGE.Search)
    now = new Date(now.getTime() + 60 * 60 * 1000)
    const newest = await searching(runs, repository)
    repository.candidates.set(newest, Array.from({ length: 2 }) as never)
    await runs.complete(newest, STAGE.Search)
    await runs.watchFound(bot)
    await settled()
    await queue.runPending()

    await expect(stored()).resolves.toEqual([
      {
        source: 'empty_runs',
        kind: 'nothing_found',
        place: 'search',
        count: 1,
        hits: [{ userId: ANN.id, botId: BOT_ID }]
      },
      {
        source: 'items_drop',
        kind: 'items_below_average',
        place: 'search',
        count: 1,
        hits: [{ userId: ANN.id, botId: BOT_ID }]
      }
    ])
  })

  it('records nothing that the user’s own key, quota or channel caused, and fails the run all the same', async () => {
    const { queue, runs, repository } = await setUp()
    for (const fault of Object.values(OWN_FAULT)) {
      const id = await searching(runs, repository)
      await runs.fail(id, STAGE.Search, 'refused', undefined, stageFailureOf(new Error('refused'), fault))
      expect(repository.runs.get(id)?.state).toBe('failed')
    }
    await settled()
    await queue.runPending()

    await expect(stored()).resolves.toEqual([])
  })

  it('fails nothing of the run when the queue of the incidents refuses the failure', async () => {
    const refusing = { send: () => Promise.reject(new Error('Redis is down')) } as unknown as JobQueue
    const { runs, repository } = await setUp({ queue: refusing })
    const id = await searching(runs, repository)

    await expect(
      runs.fail(id, STAGE.Search, 'x', undefined, stageFailureOf(new TypeError('x')))
    ).resolves.toBeUndefined()
    await settled()

    expect(repository.runs.get(id)?.state).toBe('failed')
    await expect(stored()).resolves.toEqual([])
  })

  it('tries a record that the store failed again, then leaves it a dead letter that tells of no incident of its own', async () => {
    const prisma = new PrismaIncidentStore(database)
    const failingStore: IncidentStore = {
      record: () => Promise.reject(new Error('the store is down')),
      closeQuiet: (before, at) => prisma.closeQuiet(before, at),
      deleteClosed: (before) => prisma.deleteClosed(before),
      cleanup: () => prisma.cleanup(),
      setCleanup: (cleanup, adminId, at) => prisma.setCleanup(cleanup, adminId, at),
      setSeverity: (id, severity) => prisma.setSeverity(id, severity),
      hitsOf: (id, limit) => prisma.hitsOf(id, limit),
      list: (query) => prisma.list(query),
      find: (id) => prisma.find(id)
    }
    const { queue, runs, repository } = await setUp({ store: failingStore })
    const id = await searching(runs, repository)
    await runs.fail(id, STAGE.Search, 'x', undefined, stageFailureOf(new TypeError('x')))
    await settled()
    await queue.runPending()
    await settled()
    await queue.runPending()

    expect(repository.runs.get(id)?.state).toBe('failed')
    await expect(queue.deadLetters(supportQueue)).resolves.toMatchObject([{ payload: { task: SUPPORT_TASK.Record } }])
    await expect(stored()).resolves.toEqual([])
  })

  it('closes the quiet incidents by the sweep on its schedule, which the consumer sets', async () => {
    const { queue, runs, repository } = await setUp()
    await runs.fail(await searching(runs, repository), STAGE.Search, 'x', undefined, stageFailureOf(new TypeError('x')))
    await settled()
    await queue.runPending()
    now = new Date(now.getTime() + 25 * 60 * 60 * 1000)

    await expect(queue.scheduleIds(supportQueue)).resolves.toEqual(['incidents-sweep'])
    await queue.send(supportQueue, { task: SUPPORT_TASK.Sweep }, { id: 'a-sweep' })
    await queue.runPending()

    await expect(database.incident.findMany({ select: { status: true, closedAt: true } })).resolves.toEqual([
      { status: 'closed', closedAt: now }
    ])
  })

  it('sweeps with nothing to close or to clean up, and logs nothing of it', async () => {
    const { queue } = await setUp()

    await queue.send(supportQueue, { task: SUPPORT_TASK.Sweep }, { id: 'an-empty-sweep' })
    await queue.runPending()

    await expect(queue.deadLetters(supportQueue)).resolves.toEqual([])
    await expect(stored()).resolves.toEqual([])
  })
})
