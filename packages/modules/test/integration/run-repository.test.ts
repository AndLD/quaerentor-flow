import { RUN_STATE, RUN_TRIGGER, STAGE, STAGE_STATE, type RunTrigger } from '@quaerentor/kernel'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { nextTimeWindow } from '../../src/runs/domain/time-window.js'
import { DEFAULT_TEST_RUN_LIMITS } from '../../src/runs/domain/test-runs.js'
import type { StartOutcome } from '../../src/runs/application/run-repository.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const SECOND_BOT = '00000000-0000-4000-8000-0000000000b2'
const BEN = '00000000-0000-4000-8000-00000000000e'
const BEN_BOT = '00000000-0000-4000-8000-0000000000b3'
const HOUR = 60 * 60 * 1000
const start = new Date('2026-12-12T07:00:00Z')

let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

describe("the repository of the runs and the start's transaction", () => {
  let database: Database
  let drop: () => Promise<void>
  let runs: PrismaRunRepository
  let bots: PrismaBotRepository

  let testLimits = DEFAULT_TEST_RUN_LIMITS

  const startRun = (
    botId: string,
    at: Date,
    trigger: RunTrigger = RUN_TRIGGER.Scheduled,
    limit = 5,
    addressHash?: string
  ): Promise<StartOutcome> =>
    runs.start({
      runId: newId(),
      botId,
      trigger,
      at,
      limitOf: () => Promise.resolve(limit),
      testLimits,
      ...(addressHash !== undefined && { addressHash }),
      windowOf: (lastEnd, lookBackHours) => nextTimeWindow(lastEnd, at, lookBackHours)
    })

  /** Moves a started run to its end in `state`, as its stages would. */
  const finish = async (runId: string, state: (typeof RUN_STATE)[keyof typeof RUN_STATE]): Promise<void> => {
    await database.run.update({ where: { id: runId }, data: { state } })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('runs')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    runs = new PrismaRunRepository(database)
    bots = new PrismaBotRepository(database)
    await createUser(database, ANN, start)
    for (const id of [BOT, SECOND_BOT]) {
      await bots.create(
        {
          id,
          userId: ANN,
          name: 'News',
          state: 'active',
          runnerGroup: 'default',
          version: 1,
          configuration: ownerConfiguration,
          tokens: [],
          createdAt: start,
          updatedAt: start
        },
        10
      )
    }
  })

  beforeEach(async () => {
    await database.run.deleteMany()
    await bots.setState(null, BOT, { state: 'active', pauseReason: null, at: start })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it("starts a run in the runner group of its bot, which the run keeps when the bot's group changes", async () => {
    await database.bot.update({ where: { id: BOT }, data: { runnerGroup: 'proxy' } })
    const started = await startRun(BOT, start)
    await database.bot.update({ where: { id: BOT }, data: { runnerGroup: 'default' } })

    expect(started).toMatchObject({ run: { runnerGroup: 'proxy' } })
    expect(await runs.find('run' in started && started.run ? started.run.id : '')).toMatchObject({
      runnerGroup: 'proxy'
    })
    expect((await bots.activeSchedules()).find((bot) => bot.id === BOT)?.runnerGroup).toBe('default')
  })

  it("starts a run with the bot's version and a window from the end of the last finished run", async () => {
    const first = await startRun(BOT, start)
    if (!('run' in first) || first.run === undefined) throw new Error('not started')
    await finish(first.run.id, RUN_STATE.Published)
    const later = new Date(start.getTime() + 9 * HOUR)
    const second = await startRun(BOT, later, RUN_TRIGGER.Manual)

    expect(first.run).toMatchObject({
      botId: BOT,
      userId: ANN,
      botVersion: 1,
      trigger: 'scheduled',
      state: 'queued',
      timeWindow: { from: new Date(start.getTime() - 24 * HOUR), to: start },
      stages: { search: { state: STAGE_STATE.Waiting, attempts: 0 } }
    })
    expect(second).toMatchObject({ run: { trigger: 'manual', timeWindow: { from: start, to: later } } })
    expect(await runs.find(first.run.id)).toEqual({
      ...first.run,
      state: 'published',
      updatedAt: expect.any(Date) as Date
    })
  })

  it('starts a run by hand and a preview of a paused bot, however it was paused, which stays paused', async () => {
    for (const pauseReason of ['user', 'failures', 'blocked'] as const) {
      await bots.setState(null, SECOND_BOT, { state: 'paused', pauseReason, at: start })
      for (const trigger of [RUN_TRIGGER.Manual, RUN_TRIGGER.Preview]) {
        const started = await startRun(SECOND_BOT, start, trigger)
        expect(started).toMatchObject({ run: { state: 'queued', trigger } })
        expect(started).not.toHaveProperty('refused')
        await database.run.deleteMany()
      }
      expect(await startRun(SECOND_BOT, start)).toEqual({ refused: 'paused' })
    }
    expect(await database.bot.findUniqueOrThrow({ where: { id: SECOND_BOT } })).toMatchObject({ state: 'paused' })
    await bots.setState(null, SECOND_BOT, { state: 'active', pauseReason: null, at: start })
  })

  it('starts no run of a blocked user or of an account that waits for its erasure, whatever the bot’s state', async () => {
    const refusals = async (): Promise<unknown[]> =>
      Promise.all(Object.values(RUN_TRIGGER).map((trigger) => startRun(BOT, start, trigger)))
    for (const state of ['active', 'paused'] as const) {
      await bots.setState(null, BOT, { state, pauseReason: state === 'paused' ? 'user' : null, at: start })
      await database.user.update({ where: { id: ANN }, data: { access: 'blocked' } })
      expect(await refusals()).toEqual(Object.values(RUN_TRIGGER).map(() => ({ refused: 'blocked' })))
      await database.user.update({ where: { id: ANN }, data: { access: 'active' } })
      await database.accountDeletion.create({ data: { userId: ANN, requestedAt: start, eraseAt: start } })
      expect(await refusals()).toEqual(Object.values(RUN_TRIGGER).map(() => ({ refused: 'deleting' })))
      await database.accountDeletion.delete({ where: { userId: ANN } })
    }
    expect(await database.run.count()).toBe(0)
    await bots.setState(null, BOT, { state: 'active', pauseReason: null, at: start })
  })

  it('records as skipped a run of a bot that is running, and starts none for a paused or missing bot', async () => {
    await startRun(BOT, start)
    await bots.setState(null, SECOND_BOT, { state: 'paused', pauseReason: 'user', at: start })

    expect(await startRun(BOT, start)).toMatchObject({
      refused: 'running',
      run: { state: 'skipped', skipReason: 'running' }
    })
    expect(await startRun(SECOND_BOT, start)).toEqual({ refused: 'paused' })
    expect(await startRun('00000000-0000-4000-8000-0000000000ff', start)).toEqual({ refused: 'not-found' })
    await database.bot.update({ where: { id: SECOND_BOT }, data: { deletedAt: start } })
    expect(await startRun(SECOND_BOT, start)).toEqual({ refused: 'not-found' })
    await database.bot.update({ where: { id: SECOND_BOT }, data: { deletedAt: null } })
    expect(await database.run.count()).toBe(2)
    await bots.setState(null, SECOND_BOT, { state: 'active', pauseReason: null, at: start })
  })

  it("refuses a sixth run of a user's bots in 24 hours, and counts runs older than that no more", async () => {
    for (let hour = 0; hour < 5; hour += 1) {
      const started = await startRun(hour % 2 === 0 ? BOT : SECOND_BOT, new Date(start.getTime() + hour * HOUR))
      if ('run' in started && started.run) await finish(started.run.id, RUN_STATE.Failed)
    }

    expect(await startRun(BOT, new Date(start.getTime() + 5 * HOUR))).toMatchObject({
      refused: 'limit',
      run: { state: 'skipped', skipReason: 'limit' }
    })
    expect(await startRun(BOT, new Date(start.getTime() + 24 * HOUR + 1))).toMatchObject({ run: { state: 'queued' } })
  })

  /** Starts a test run of the bot and ends it in `state`; the outcome of the start. */
  const testRun = async (
    at: Date,
    state: (typeof RUN_STATE)[keyof typeof RUN_STATE] = RUN_STATE.Previewed
  ): Promise<StartOutcome> => {
    const outcome = await startRun(BOT, at, RUN_TRIGGER.Test)
    if (!('refused' in outcome)) await finish(outcome.run.id, state)
    return outcome
  }

  it('counts no test run among the plan’s runs, and no run of the plan among the test runs', async () => {
    for (let count = 0; count < 3; count += 1) await testRun(start)

    expect(await startRun(BOT, start, RUN_TRIGGER.Manual, 1)).toMatchObject({ run: { state: 'queued' } })
    await database.run.deleteMany({ where: { trigger: RUN_TRIGGER.Test } })
    await database.run.updateMany({ data: { state: RUN_STATE.Published } })
    expect(await testRun(start)).toMatchObject({ run: { trigger: 'test' } })
  })

  it('limits the test runs of a user in 24 hours and in all, without a run the service failed', async () => {
    for (let count = 0; count < 2; count += 1) await testRun(start)
    await testRun(start, RUN_STATE.Failed)
    await testRun(new Date(start.getTime() + HOUR))

    expect(await testRun(new Date(start.getTime() + 2 * HOUR))).toEqual({
      refused: 'test-runs-today',
      opensAt: new Date(start.getTime() + 24 * HOUR)
    })
    const later = new Date(start.getTime() + 26 * HOUR)
    expect(await testRun(later)).toMatchObject({ run: { state: 'queued' } })
    expect(await testRun(later)).toMatchObject({ run: { state: 'queued' } })
    expect(await testRun(new Date(start.getTime() + 60 * HOUR))).toEqual({ refused: 'test-runs-used' })
    // A refusal records no run
    expect(await database.run.count({ where: { state: RUN_STATE.Skipped } })).toBe(0)
  })

  it("searches the web too in a few test runs of a user and of the service's day, and then in the news alone", async () => {
    testLimits = { ...DEFAULT_TEST_RUN_LIMITS, perUser: 10, perUserADay: 10, startedPerUserADay: 10, widerADay: 2 }
    const widerRun = async (at: Date): Promise<boolean> => {
      const outcome = await runs.start({
        runId: newId(),
        botId: BOT,
        trigger: RUN_TRIGGER.Test,
        at,
        limitOf: () => Promise.resolve(0),
        testLimits,
        wider: true,
        windowOf: () => ({ from: new Date(at.getTime() - HOUR), to: at })
      })
      if (!('run' in outcome) || !outcome.run) throw new Error('not started')
      await finish(outcome.run.id, RUN_STATE.Failed)
      return outcome.run.wider === true
    }
    try {
      expect(await runs.testUsage(ANN, start, testLimits)).toMatchObject({ widerLeft: 2 })
      expect(await widerRun(start)).toBe(true)
      expect(await widerRun(start)).toBe(true)
      // The user's two are used, whether the runs failed or not: their searches were paid
      expect(await widerRun(new Date(start.getTime() + 25 * HOUR))).toBe(false)
      testLimits = { ...testLimits, widerPerUser: 5 }
      expect(await runs.testUsage(ANN, start, testLimits)).toMatchObject({ widerLeft: 0 })
      expect(await runs.testUsage(ANN, new Date(start.getTime() + 25 * HOUR), testLimits)).toMatchObject({
        widerLeft: 3
      })
    } finally {
      testLimits = DEFAULT_TEST_RUN_LIMITS
    }
  })

  it('stops a user whose test runs keep failing after six started in 24 hours, with none of their tries used', async () => {
    for (let count = 0; count < 6; count += 1) {
      expect(await testRun(new Date(start.getTime() + count * 1000), RUN_STATE.Failed)).not.toHaveProperty('refused')
    }

    expect(await testRun(new Date(start.getTime() + HOUR))).toEqual({
      refused: 'test-runs-today',
      opensAt: new Date(start.getTime() + 24 * HOUR)
    })
    expect(await runs.testUsage(ANN, new Date(start.getTime() + HOUR), testLimits)).toMatchObject({
      used: 0,
      today: 0
    })
  })

  it('limits the test runs of the whole service in 24 hours, with the failed ones', async () => {
    testLimits = { ...DEFAULT_TEST_RUN_LIMITS, perUser: 10, perUserADay: 10, serviceADay: 2, startedPerUserADay: 10 }
    try {
      await testRun(start, RUN_STATE.Failed)
      await testRun(new Date(start.getTime() + HOUR))

      expect(await testRun(new Date(start.getTime() + 2 * HOUR))).toEqual({
        refused: 'test-service-full',
        opensAt: new Date(start.getTime() + 24 * HOUR)
      })
      expect(await testRun(new Date(start.getTime() + 25 * HOUR))).toMatchObject({ run: { state: 'queued' } })
    } finally {
      testLimits = DEFAULT_TEST_RUN_LIMITS
    }
  })

  /** A second account with a bot of its own, for the limits that two accounts share; gone with its runs after `check`. */
  const withBen = async (check: () => Promise<void>): Promise<void> => {
    await createUser(database, BEN, start)
    await bots.create(
      {
        id: BEN_BOT,
        userId: BEN,
        name: 'News',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: ownerConfiguration,
        tokens: [],
        createdAt: start,
        updatedAt: start
      },
      10
    )
    try {
      await check()
    } finally {
      testLimits = DEFAULT_TEST_RUN_LIMITS
      await database.run.deleteMany()
      await database.writtenPost.deleteMany()
      await database.botVersion.deleteMany({ where: { botId: BEN_BOT } })
      await database.bot.delete({ where: { id: BEN_BOT } })
      await database.user.delete({ where: { id: BEN } })
    }
  }

  const testFrom = async (
    botId: string,
    at: Date,
    addressHash: string,
    state: (typeof RUN_STATE)[keyof typeof RUN_STATE] = RUN_STATE.Previewed
  ): Promise<StartOutcome> => {
    const outcome = await startRun(botId, at, RUN_TRIGGER.Test, 5, addressHash)
    if (!('refused' in outcome)) await finish(outcome.run.id, state)
    return outcome
  }

  it('counts a run the provider blocked among those started and the service’s, and as none of the user’s tries', async () => {
    testLimits = { ...DEFAULT_TEST_RUN_LIMITS, startedPerUserADay: 2 }
    try {
      for (let count = 0; count < 2; count += 1) {
        const outcome = await testRun(start, RUN_STATE.Skipped)
        const runId = 'run' in outcome && outcome.run ? outcome.run.id : ''
        await database.run.update({ where: { id: runId }, data: { skipReason: 'provider' } })
      }

      expect(await testRun(start)).toMatchObject({ refused: 'test-runs-today' })
      expect(await runs.testUsage(ANN, start, testLimits)).toMatchObject({ used: 0, today: 0 })
      // All of the day kept for newcomers: who has seen a post has nothing left, and waits
      const none = { ...DEFAULT_TEST_RUN_LIMITS, serviceADay: 1 }
      const seen = await database.run.findFirstOrThrow()
      await database.run.update({ where: { id: seen.id }, data: { state: RUN_STATE.Previewed, skipReason: null } })
      await database.writtenPost.create({
        data: { runId: seen.id, destinationId: 'test-post', botId: BOT, blocks: [], createdAt: start }
      })
      expect((await runs.testUsage(ANN, start, none)).serviceOpensAt).toEqual(new Date(start.getTime() + 24 * HOUR))
    } finally {
      testLimits = DEFAULT_TEST_RUN_LIMITS
      await database.writtenPost.deleteMany()
    }
  })

  it('limits the test runs of one network address, of two accounts together, and keeps its hash for a day only', async () => {
    testLimits = { ...DEFAULT_TEST_RUN_LIMITS, perAddressADay: 2 }
    await withBen(async () => {
      const at = (hours: number): Date => new Date(start.getTime() + hours * HOUR)
      await testFrom(BOT, at(0), 'home')
      // A run whose topics were then refused counts against its address too: it spent a judgement
      await testFrom(BEN_BOT, at(1), 'home', RUN_STATE.Skipped)

      expect(await testFrom(BEN_BOT, at(2), 'home')).toEqual({ refused: 'test-address-used', opensAt: at(24) })
      expect(await testFrom(BEN_BOT, at(2), 'work')).toMatchObject({ run: { state: 'queued' } })
      expect(await testFrom(BOT, at(26), 'home')).toMatchObject({ run: { state: 'queued' } })
      expect(await database.testRunAddress.findMany({ where: { at: { lte: at(2) } } })).toEqual([])
    })
  })

  it('keeps a part of the service’s runs of a day for those who have seen no post yet', async () => {
    testLimits = { ...DEFAULT_TEST_RUN_LIMITS, serviceADay: 3, keptForNewcomers: 2 }
    await withBen(async () => {
      const first = await testRun(start)
      // Nothing was written yet, so Ann is still a newcomer
      expect(await testRun(start)).not.toHaveProperty('refused')
      await database.writtenPost.create({
        data: {
          runId: 'run' in first && first.run ? first.run.id : '',
          destinationId: 'test-post',
          botId: BOT,
          blocks: [],
          createdAt: start
        }
      })

      expect(await testRun(new Date(start.getTime() + HOUR))).toMatchObject({ refused: 'test-service-full' })
      expect(await testFrom(BEN_BOT, new Date(start.getTime() + HOUR), 'ben')).toMatchObject({
        run: { state: 'queued' }
      })
    })
  })

  it('starts one run when a scheduled and a manual start of a bot come at once', async () => {
    const outcomes = await Promise.all([
      startRun(BOT, start),
      startRun(BOT, start, RUN_TRIGGER.Manual),
      startRun(BOT, start)
    ])

    expect(outcomes.filter((outcome) => !('refused' in outcome))).toHaveLength(1)
    expect(await database.run.count({ where: { state: RUN_STATE.Queued } })).toBe(1)
  })

  it('moves a run only from the state it is in, and lists the newest first', async () => {
    const started = await startRun(BOT, start)
    if (!('run' in started) || started.run === undefined) throw new Error('not started')
    const { id } = started.run
    const record = { state: STAGE_STATE.Running, attempts: 1 }
    const later = new Date(start.getTime() + HOUR)

    const moved = await runs.move(id, {
      from: [RUN_STATE.Queued],
      to: RUN_STATE.Searching,
      stage: STAGE.Search,
      record,
      at: later
    })
    const again = await runs.move(id, {
      from: [RUN_STATE.Queued],
      to: RUN_STATE.Searching,
      stage: STAGE.Search,
      record,
      at: later
    })
    const second = await startRun(SECOND_BOT, later)

    expect(moved).toMatchObject({
      state: 'searching',
      stages: { search: record, writing: { state: 'waiting' } },
      updatedAt: later
    })
    expect(again).toBeNull()
    expect((await runs.list(BOT, 10)).map((run) => run.id)).toEqual([id])
    expect(second).toMatchObject({ run: { botId: SECOND_BOT } })
    expect(await runs.find('00000000-0000-4000-8000-0000000000ff')).toBeNull()
  })

  it("ends a queued run skipped with its reason, and knows whether the run's user is blocked (I-66)", async () => {
    const started = await startRun(BOT, start)
    if (!('run' in started) || started.run === undefined) throw new Error('not started')

    expect(await runs.isBlocked(ANN)).toBe(false)
    await database.user.update({ where: { id: ANN }, data: { access: 'blocked' } })
    expect(await runs.isBlocked(ANN)).toBe(true)
    await database.user.update({ where: { id: ANN }, data: { access: 'active' } })

    const skipped = await runs.move(started.run.id, {
      from: [RUN_STATE.Queued],
      to: RUN_STATE.Skipped,
      stage: STAGE.Search,
      record: started.run.stages[STAGE.Search],
      at: start,
      skipReason: 'paused'
    })

    expect(skipped).toMatchObject({ state: 'skipped', skipReason: 'paused' })
  })

  it('reads back what judging a candidate added to it, and nothing for one with no judgement', async () => {
    const started = await startRun(BOT, start)
    const runId = 'run' in started ? (started.run?.id ?? '') : ''
    const found = {
      topicId: 'economy',
      query: 'q',
      title: 'T',
      link: 'https://a.example/1',
      source: 'a.example',
      summary: '',
      publishedAt: start,
      foundBy: ['tavily'],
      fate: 'found' as const
    }
    await runs.replaceCandidates(runId, [found, { ...found, partId: 'rates' }, found, found])

    await runs.judgeCandidates(runId, [
      { position: 0, fate: 'taken', importance: 5, keptIn: { topicId: 'economy', partId: 'rates' } },
      { position: 1, fate: 'kept', importance: 2, keptIn: { topicId: 'economy' } },
      { position: 2, fate: 'excluded', excludedGroup: 'war' }
    ])

    expect(await runs.candidatesOf(runId)).toEqual([
      { ...found, fate: 'taken', importance: 5, keptIn: { topicId: 'economy', partId: 'rates' } },
      { ...found, partId: 'rates', fate: 'kept', importance: 2, keptIn: { topicId: 'economy' } },
      { ...found, fate: 'excluded', excludedGroup: 'war' },
      found
    ])
  })

  it('deletes the candidates of the finished runs that began before a time, and keeps those of a run at work (I-116)', async () => {
    const candidate = {
      topicId: 'economy',
      query: 'q',
      title: 'T',
      link: 'https://a.example/1',
      source: 'a.example',
      summary: '',
      publishedAt: start,
      foundBy: ['tavily'],
      fate: 'found' as const
    }
    // The records the tests before this one left do not count
    await database.runCandidate.deleteMany()
    const idOf = (started: StartOutcome): string => ('run' in started ? (started.run?.id ?? '') : '')
    const old = idOf(await startRun(BOT, new Date(start.getTime() + 200 * HOUR), RUN_TRIGGER.Manual, 500))
    await finish(old, RUN_STATE.Published)
    const oldAtWork = idOf(await startRun(BOT, new Date(start.getTime() + 201 * HOUR), RUN_TRIGGER.Manual, 500))
    const recent = idOf(await startRun(SECOND_BOT, new Date(start.getTime() + 300 * HOUR), RUN_TRIGGER.Manual, 500))
    await finish(recent, RUN_STATE.Published)
    for (const id of [old, oldAtWork, recent]) await runs.replaceCandidates(id, [candidate, candidate])

    expect(await runs.deleteCandidatesBefore(new Date(start.getTime() + 250 * HOUR))).toBe(2)

    expect(await runs.candidatesOf(old)).toEqual([])
    expect(await runs.candidatesOf(oldAtWork)).toHaveLength(2)
    expect(await runs.candidatesOf(recent)).toHaveLength(2)
    expect(await runs.deleteCandidatesBefore(new Date(start.getTime() + 250 * HOUR))).toBe(0)
  })

  it('gives the unfinished runs that have not moved since a time, of every bot', async () => {
    const started = await startRun(BOT, new Date(start.getTime() + 100 * HOUR), RUN_TRIGGER.Manual, 500)
    const id = 'run' in started && started.run ? started.run.id : ''
    const ids = async (hours: number): Promise<string[]> =>
      (await runs.unfinishedBefore(new Date(start.getTime() + hours * HOUR))).map((run) => run.id)

    expect(await ids(101)).toContain(id)
    expect(await ids(100)).not.toContain(id)
    await finish(id, RUN_STATE.Published)
    expect(await ids(101)).not.toContain(id)
  })

  it("gives a bot's newest scheduled runs that started, newest first", async () => {
    for (const [hour, state] of [
      [0, RUN_STATE.Published],
      [1, RUN_STATE.Failed],
      [2, RUN_STATE.Failed]
    ] as const) {
      const started = await startRun(BOT, new Date(start.getTime() + hour * HOUR))
      if ('run' in started && started.run) await finish(started.run.id, state)
    }
    await startRun(BOT, new Date(start.getTime() + 3 * HOUR), RUN_TRIGGER.Manual)
    await startRun(BOT, new Date(start.getTime() + 4 * HOUR))

    expect(await runs.newestScheduledStates(BOT, 3)).toEqual(['failed', 'failed', 'published'])
  })
})

describe("the bots' schedules and snapshots in the store", () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('bot_schedules')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, start)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('gives the schedules of the active bots, a version of a configuration, and pauses a bot of a user only', async () => {
    const bots = new PrismaBotRepository(database)
    expect(await bots.activeSchedules()).toEqual([])
    for (const id of [BOT, SECOND_BOT]) {
      await bots.create(
        {
          id,
          userId: ANN,
          name: 'News',
          state: 'active',
          runnerGroup: 'default',
          version: 1,
          configuration: ownerConfiguration,
          tokens: [],
          createdAt: start,
          updatedAt: start
        },
        10
      )
    }
    const changed = { ...ownerConfiguration, schedule: { times: ['09:00'] } }
    await bots.saveVersion(ANN, BOT, { version: 1, name: 'News', configuration: changed, at: start })

    expect(
      await bots.setState('00000000-0000-4000-8000-00000000000b', BOT, {
        state: 'paused',
        pauseReason: 'user',
        at: start
      })
    ).toBeNull()
    expect(await bots.setState(ANN, SECOND_BOT, { state: 'paused', pauseReason: 'user', at: start })).toMatchObject({
      state: 'paused',
      pauseReason: 'user'
    })
    expect(await bots.activeSchedules()).toEqual([
      { id: BOT, runnerGroup: 'default', times: ['09:00'], timeZone: 'Europe/Kyiv' }
    ])
    expect(await bots.configurationOf(BOT, 1)).toEqual(ownerConfiguration)
    expect(await bots.configurationOf(BOT, 3)).toBeNull()
  })
})
