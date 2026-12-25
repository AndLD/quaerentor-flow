import { randomUUID } from 'node:crypto'
import { STAGE } from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { PrismaRunEraser } from '../../src/publishing/infrastructure/prisma-run-eraser.js'
import { CANDIDATE_FATE, type CandidateRecord, Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingQueue } from '../support/memory-runs.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { createTestDatabase } from './support/test-database.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

// What a run left, read and deleted in one transaction (task 13.4), in the store.

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const DAY = 24 * 3_600_000
const start = new Date('2026-12-02T12:00:00Z')
const MIN_KEPT_RUNS = 2

describe('the store of what a run left', () => {
  let database: Database
  let drop: () => Promise<void>
  let now: Date
  const clock = { now: () => now }
  let runs: Runs
  let bots: Bots
  let eraser: PrismaRunEraser
  let botId: string

  const candidate = (source: string): CandidateRecord => ({
    topicId: 'economy',
    query: 'курс',
    title: 'НБУ зберіг облікову ставку',
    link: `https://${source}/a`,
    source,
    summary: '',
    publishedAt: start,
    foundBy: ['tavily'],
    fate: CANDIDATE_FATE.Found
  })

  /** A run that kept news of these hosts, taken to the end of its writing, with its post, its story and a fixed item. */
  async function finishedRun(hosts: readonly string[]): Promise<string> {
    now = new Date(now.getTime() + DAY)
    const started = await runs.runNow(ANN, botId)
    if (!started.ok) throw new Error(`the run did not start: ${started.error}`)
    const { id } = started.value
    await runs.begin(id, STAGE.Search)
    await runs.recordCandidates(id, hosts.map(candidate))
    await runs.judgeCandidates(
      id,
      hosts.map((_host, position) => ({
        position,
        fate: CANDIDATE_FATE.Taken,
        keptIn: { topicId: 'economy', partId: 'rates' }
      }))
    )
    await runs.complete(id, STAGE.Search)
    await runs.begin(id, STAGE.Writing)
    await runs.complete(id, STAGE.Writing)
    await runs.begin(id, STAGE.Publishing)
    await runs.complete(id, STAGE.Publishing, 'published')
    await database.item.create({
      data: {
        id: randomUUID(),
        botId,
        runId: id,
        title: 't',
        link: 'https://a.example/1',
        normalizedLink: 'a.example/1',
        source: 'a.example',
        summary: '',
        publishedAt: start,
        foundBy: [],
        topicId: 'economy',
        importance: 1,
        createdAt: now
      }
    })
    await database.writtenPost.create({
      data: { runId: id, destinationId: 'main', botId, blocks: [], createdAt: now }
    })
    await database.runFixedItem.create({
      data: { runId: id, itemId: 'weather', botId, reason: 'none', createdAt: now }
    })
    await database.delivery.create({
      data: {
        runId: id,
        destinationId: 'main',
        botId,
        chat: '@c',
        messages: [{ kind: 'text', body: 'b', id: 1 }],
        state: 'delivered',
        createdAt: now,
        updatedAt: now
      }
    })
    return id
  }

  /** The bot's use of an outlet that a run added. */
  async function foundOutlet(address: string, run: string, changes: { reviewed?: boolean } = {}): Promise<string> {
    const entry = await database.libraryEntry.create({
      data: {
        id: randomUUID(),
        kind: 'outlet',
        address,
        name: address,
        visibility: 'pending',
        ...(changes.reviewed === true && { reviewedAt: now }),
        createdAt: now,
        updatedAt: now
      }
    })
    await database.libraryUse.create({
      data: { entryId: entry.id, botId, found: true, foundByRun: run, keptRuns: 9, topics: ['stale'], createdAt: now }
    })
    return entry.id
  }

  beforeAll(async () => {
    const test = await createTestDatabase('run_eraser')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, start)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    await database.libraryEntry.deleteMany()
    await database.item.deleteMany()
    await database.writtenPost.deleteMany()
    await database.runFixedItem.deleteMany()
    await database.delivery.deleteMany()
    await database.run.deleteMany()
    now = start
    const queue = new RecordingQueue()
    const limits = largeLimits()
    bots = new Bots(new PrismaBotRepository(database), new BotSchedules(queue), clock, randomUUID, limits)
    runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      queue,
      clock,
      randomUUID,
      { pauseAfterFailures: 3 },
      limits,
      new RecordingNotifier()
    )
    eraser = new PrismaRunEraser(database)
    const created = await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    if (!created.ok) throw new Error('the bot was not created')
    botId = created.value.id
  })

  it('reads the run, whether it is the newest, what it holds, and the outlets it added that go and that stay', async () => {
    const older = await finishedRun(['a.example', 'kept.example'])
    await foundOutlet('gone.example', older)
    await foundOutlet('reviewed.example', older, { reviewed: true })
    await foundOutlet('kept.example', older)
    // Two other runs kept the news of kept.example: the rule asks for two, so the outlet needs no help of this run
    await finishedRun(['kept.example'])
    const newest = await finishedRun(['kept.example'])
    await foundOutlet('own.example', newest)

    expect(await eraser.read(older, MIN_KEPT_RUNS)).toMatchObject({
      runId: older,
      botId,
      state: 'published',
      isNewest: false,
      candidates: 2,
      items: 1,
      outlets: { goes: ['gone.example'], stays: ['kept.example', 'reviewed.example'] }
    })
    expect(await eraser.read(newest, MIN_KEPT_RUNS)).toMatchObject({
      isNewest: true,
      outlets: { goes: ['own.example'], stays: [] }
    })
    expect(await eraser.read(randomUUID(), MIN_KEPT_RUNS)).toBeNull()
  })

  it("deletes the run and everything with its id in one transaction, keeps the outlets that stay as the bot's own, and counts the others again", async () => {
    const older = await finishedRun(['a.example', 'kept.example'])
    const gone = await foundOutlet('gone.example', older)
    const stays = await foundOutlet('kept.example', older)
    const newest = await finishedRun(['kept.example'])

    const outcome = await eraser.erase(newest, MIN_KEPT_RUNS)

    expect(outcome).toEqual({
      erased: { posts: 1, deliveries: 1, fixedItems: 1, items: 1, candidates: 1, outlets: { removed: 0, kept: 0 } },
      left: []
    })
    expect(await database.run.findUnique({ where: { id: newest } })).toBeNull()
    expect(await database.run.findUnique({ where: { id: older } })).not.toBeNull()
    // The cleared run kept kept.example too: only the older one is left, which is fewer than the rule asks
    expect(await database.libraryUse.findUnique({ where: { entryId_botId: { entryId: stays, botId } } })).toMatchObject(
      {
        keptRuns: 1,
        topics: ['economy/rates'],
        foundByRun: older
      }
    )
    // An outlet no run of the bot kept any more counts 0
    expect(await database.libraryUse.findUnique({ where: { entryId_botId: { entryId: gone, botId } } })).toMatchObject({
      keptRuns: 0,
      topics: []
    })

    expect(await eraser.erase(older, 5)).toMatchObject({
      erased: { outlets: { removed: 2, kept: 0 } },
      left: []
    })
    expect(await database.libraryUse.count({ where: { botId } })).toBe(0)
    expect(await database.libraryEntry.count()).toBe(2)
    expect(await database.item.count()).toBe(0)
  })

  it('takes the sites that the erased run had found out of the bot by a version of the service, and the ones that stay are not touched (I-202)', async () => {
    const run = await finishedRun(['a.example'])
    await foundOutlet('gone.example', run)
    await foundOutlet('reviewed.example', run, { reviewed: true })
    expect(await bots.changeSources(botId, 'service', {})).toBe(true)

    await eraser.erase(run, MIN_KEPT_RUNS)

    const versions = await database.botVersion.findMany({ where: { botId }, orderBy: { version: 'asc' } })
    expect(versions.map(({ author, changes }) => [author, changes])).toEqual([
      ['user', []],
      ['service', ['sources']],
      ['service', ['sources']]
    ])
    expect(versions[2]).toMatchObject({
      sources: [{ kind: 'outlet', address: 'reviewed.example', private: false }],
      sourcesChange: { added: [], removed: [{ kind: 'outlet', address: 'gone.example', private: false }] }
    })
  })

  it('leaves an outlet that stays with the bot with no run to go by', async () => {
    const run = await finishedRun(['a.example'])
    const reviewed = await foundOutlet('reviewed.example', run, { reviewed: true })

    await eraser.erase(run, MIN_KEPT_RUNS)

    expect(
      await database.libraryUse.findUnique({ where: { entryId_botId: { entryId: reviewed, botId } } })
    ).toMatchObject({
      foundByRun: null,
      found: true
    })
  })

  it('refuses while a run of the bot works, touches nothing, and answers a run that is not there', async () => {
    const run = await finishedRun(['a.example'])
    expect(await eraser.busy(run)).toBe(false)
    now = new Date(now.getTime() + DAY)
    await runs.runNow(ANN, botId)

    expect(await eraser.busy(run)).toBe(true)
    expect(await eraser.busy(randomUUID())).toBe(false)
    expect(await eraser.erase(run, MIN_KEPT_RUNS)).toEqual({ refused: 'running' })
    expect(await database.run.count({ where: { id: run } })).toBe(1)
    expect(await database.item.count({ where: { runId: run } })).toBe(1)
    expect(await eraser.erase(randomUUID(), MIN_KEPT_RUNS)).toEqual({ refused: 'not-found' })
  })
})
