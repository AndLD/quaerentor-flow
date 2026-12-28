import { NO_COPIES } from '../support/no-copies.js'
import { NO_IMAGES } from '../support/no-images.js'
import { NO_GIFTS, NO_MANAGER_NOTICES } from '../support/manager-fakes.js'
import { ONE_JOB_A_STAGE } from '../support/stage-concurrency.js'
import { RequestSecrets } from '../../src/bots/application/request-secrets.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { runsQueue, stageQueue } from '@quaerentor/contracts'
import {
  RUN_STATE,
  RUN_TRIGGER,
  STAGE,
  SecretRefused,
  STAGE_STATE,
  type RunState,
  NOTIFICATION_KIND
} from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { BotsController } from '../../src/bots/interfaces/bots.controller.js'
import { DestinationTokens } from '../../src/bots/application/destination-tokens.js'
import { scheduleJobsOf } from '../../src/bots/domain/schedule.js'
import { MissingSecretKeys } from '../../src/secrets/index.js'
import { DEFAULT_TEST_RUN_LIMITS, Runs, type RunSettings, runSettingsOf } from '../../src/runs/index.js'
import { failedInARow } from '../../src/runs/domain/run-flow.js'
import { nextTimeWindow } from '../../src/runs/domain/time-window.js'
import { RunStartConsumer } from '../../src/runs/interfaces/run-start.consumer.js'
import { ChannelTestController, RunsController } from '../../src/runs/interfaces/runs.controller.js'
import { MemoryBots } from '../support/memory-bots.js'
import { MemoryRuns, RecordingQueue } from '../support/memory-runs.js'
import { MemoryTokens } from '../support/memory-tokens.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { NO_BOT_DRAFTS } from '../support/no-bot-drafts.js'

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
const at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }
const HOUR = 60 * 60 * 1000

/** A bot of Ann's, its bots facade over memory, and the queue it schedules in. */
async function oneBot(): Promise<{ bots: Bots; queue: RecordingQueue; store: MemoryBots }> {
  const queue = new RecordingQueue()
  const store = new MemoryBots()
  const bots = new Bots(store, new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
  await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
  return { bots, queue, store }
}

let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

describe('a runner with no key pair of the secrets', () => {
  it('refuses every secret, and serves the rest', () => {
    const cipher = new MissingSecretKeys()

    expect(() => cipher.decrypt()).toThrow('no key pair of the secrets is configured')
    expect(() => cipher.encrypt()).toThrow(SecretRefused)
    expect(cipher.keyIdOf()).toBe('')
  })
})

describe('the time window of a run', () => {
  const start = new Date('2026-12-12T07:00:00Z')

  it('starts where the last finished run ended, never further back than the look-back limit, and never after its start', () => {
    expect(nextTimeWindow(null, start, 24)).toEqual({ from: new Date(start.getTime() - 24 * HOUR), to: start })
    expect(nextTimeWindow(new Date(start.getTime() - 9 * HOUR), start, 24).from).toEqual(
      new Date(start.getTime() - 9 * HOUR)
    )
    expect(nextTimeWindow(new Date(start.getTime() - 30 * HOUR), start, 24).from).toEqual(
      new Date(start.getTime() - 24 * HOUR)
    )
    expect(nextTimeWindow(new Date(start.getTime() + HOUR), start, 24)).toEqual({ from: start, to: start })
  })

  it('pauses a bot after its scheduled runs failed in a row, not before', () => {
    expect(failedInARow([RUN_STATE.Failed, RUN_STATE.Failed, RUN_STATE.Failed], 3)).toBe(true)
    expect(failedInARow([RUN_STATE.Failed, RUN_STATE.Published, RUN_STATE.Failed], 3)).toBe(false)
    expect(failedInARow([RUN_STATE.Failed, RUN_STATE.Failed], 3)).toBe(false)
  })

  it('reads its numbers from the environment', () => {
    expect(
      runSettingsOf({
        PAUSE_AFTER_FAILED_RUNS: 3,
        TEST_RUNS_PER_USER: 5,
        TEST_RUNS_PER_USER_A_DAY: 3,
        TEST_RUNS_A_DAY: 40,
        TEST_RUNS_STARTED_PER_USER_A_DAY: 6,
        TEST_RUNS_PER_ADDRESS_A_DAY: 5,
        TEST_RUNS_KEPT_FOR_NEWCOMERS: 15,
        TEST_JUDGEMENTS_PER_USER_A_DAY: 10,
        BOT_IDEAS_PER_USER_A_DAY: 10,
        BOT_IDEAS_A_DAY: 60,
        TEST_WIDER_RUNS_PER_USER: 2,
        TEST_WIDER_RUNS_A_DAY: 5,
        TEST_KEYS_KEPT_PERCENT: 30
      })
    ).toEqual({
      pauseAfterFailures: 3,
      testRuns: {
        perUser: 5,
        perUserADay: 3,
        serviceADay: 40,
        startedPerUserADay: 6,
        perAddressADay: 5,
        keptForNewcomers: 15,
        judgementsPerUserADay: 10,
        ideasPerUserADay: 10,
        ideasADay: 60,
        widerPerUser: 2,
        widerADay: 5,
        keptForTestsPercent: 30
      }
    })
  })
})

describe("a bot's schedule in the queue", () => {
  it('is a repeated job per time of day, in its time zone, starting a scheduled run of the bot', async () => {
    const { queue } = await oneBot()

    expect(scheduleJobsOf('bot', ['07:00', '16:30'])).toEqual([
      { id: 'bot@0700', cron: '0 7 * * *' },
      { id: 'bot@1630', cron: '30 16 * * *' }
    ])
    expect([...queue.schedules]).toEqual([
      [
        `${BOT_ID}@0700`,
        {
          queue: runsQueue().name,
          schedule: { cron: '0 7 * * *', timeZone: 'Europe/Kyiv' },
          payload: { botId: BOT_ID, trigger: 'scheduled' }
        }
      ],
      [
        `${BOT_ID}@1600`,
        {
          queue: runsQueue().name,
          schedule: { cron: '0 16 * * *', timeZone: 'Europe/Kyiv' },
          payload: { botId: BOT_ID, trigger: 'scheduled' }
        }
      ]
    ])
  })

  it("keeps a bot's schedule in the runs queue of its group, and reconciles every group", async () => {
    const { bots, queue, store } = await oneBot()
    const bot = store.bots.get(BOT_ID)
    if (bot === undefined) throw new Error('no bot')
    store.bots.set(BOT_ID, { ...bot, runnerGroup: 'proxy' })
    await bots.reconcileSchedules()

    expect([...queue.schedules.values()].map((job) => job.queue)).toEqual([
      runsQueue('proxy').name,
      runsQueue('proxy').name
    ])
    await bots.pause(ANN, BOT_ID)
    expect(queue.schedules.size).toBe(0)
  })

  it('follows a save, a pause, a resume and a deletion, and is rebuilt from the store', async () => {
    const { bots, queue, store } = await oneBot()
    const configuration = { ...ownerConfiguration, schedule: { times: ['08:15'] } }

    await bots.update(ANN, BOT_ID, { name: 'News', version: 1, configuration })
    expect([...queue.schedules.keys()]).toEqual([`${BOT_ID}@0815`])
    expect(await bots.pause(ANN, BOT_ID)).toMatchObject({ ok: true, value: { state: 'paused', pauseReason: 'user' } })
    expect(queue.schedules.size).toBe(0)
    expect(await bots.resume(ANN, BOT_ID)).toMatchObject({ ok: true, value: { state: 'active' } })
    expect([...queue.schedules.keys()]).toEqual([`${BOT_ID}@0815`])
    await bots.pauseForFailures(BOT_ID)
    expect((await store.find(ANN.id, BOT_ID))?.pauseReason).toBe('failures')
    expect(queue.schedules.size).toBe(0)
    await bots.resume(ANN, BOT_ID)
    await queue.unschedule(runsQueue(), `${BOT_ID}@0815`)
    await queue.schedule(
      runsQueue(),
      'gone@0700',
      { cron: '0 7 * * *', timeZone: 'UTC' },
      { botId: 'gone', trigger: 'scheduled' }
    )
    await bots.reconcileSchedules()
    expect([...queue.schedules.keys()]).toEqual([`${BOT_ID}@0815`])
    expect(await bots.configurationOf(BOT_ID, 2)).toEqual(configuration)
    expect(await bots.pause({ ...ANN, id: 'bob' }, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.pause(ANN, 'not-a-uuid')).toEqual({ ok: false, error: 'not-found' })
    await bots.delete(ANN, BOT_ID)
    expect(queue.schedules.size).toBe(0)
  })

  it("is mirrored from the store after another module paused the bot, and for no bot that is not the user's (I-66)", async () => {
    const { bots, queue, store } = await oneBot()
    expect(queue.schedules.size).toBe(2)

    await store.setState(ANN.id, BOT_ID, { state: 'paused', pauseReason: 'blocked', at: clock.now() })
    await bots.syncSchedule('bob', BOT_ID)
    expect(queue.schedules.size).toBe(2)
    await bots.syncSchedule(ANN.id, 'not-a-uuid')
    await bots.syncSchedule(ANN.id, BOT_ID)

    expect(queue.schedules.size).toBe(0)
  })

  it('is paused and resumed by its routes', async () => {
    const { bots } = await oneBot()
    const controller = new BotsController(
      bots,
      new DestinationTokens(bots, new MemoryTokens(), null, { refusalOf: () => Promise.resolve(null) }, clock),
      new RequestSecrets(bots, new MemoryRequestSecrets(), null, { now: () => new Date(0) }, NO_BOT_DRAFTS),
      NO_COPIES,
      NO_IMAGES,
      NO_MANAGER_NOTICES,
      NO_GIFTS
    )

    expect(await controller.pause(ANN, BOT_ID)).toMatchObject({ state: 'paused', pauseReason: 'user' })
    expect(await controller.resume(ANN, BOT_ID)).not.toHaveProperty('pauseReason')
  })
})

describe('the clean-up of the old candidate records (I-116)', () => {
  const withSettings = async (settings: RunSettings): Promise<{ runs: Runs; repository: MemoryRuns }> => {
    const { bots, queue } = await oneBot()
    const repository = new MemoryRuns()
    const runs = new Runs(repository, bots, queue, clock, newId, settings, largeLimits(), new RecordingNotifier())
    return { runs, repository }
  }

  it('deletes nothing and asks the store nothing while it is off, which is the default', async () => {
    const { runs, repository } = await withSettings({ pauseAfterFailures: 3 })
    repository.cleaned = 7

    expect(await runs.deleteOldCandidates()).toBe(0)
    expect(repository.cutoffsOfCandidates).toEqual([])
  })

  it('deletes the records of the runs older than its age in days, and says how many went', async () => {
    const { runs, repository } = await withSettings({ pauseAfterFailures: 3, candidatesCleanupDays: 30 })
    repository.cleaned = 7

    expect(await runs.deleteOldCandidates()).toBe(7)
    expect(repository.cutoffsOfCandidates).toEqual([new Date(at.getTime() - 30 * 24 * HOUR)])
  })
})

describe('the runs', () => {
  async function setUp(): Promise<{
    runs: Runs
    repository: MemoryRuns
    queue: RecordingQueue
    store: MemoryBots
    notifier: RecordingNotifier
  }> {
    const { bots, queue, store } = await oneBot()
    const repository = new MemoryRuns()
    const notifier = new RecordingNotifier()
    return {
      notifier,
      runs: new Runs(
        repository,
        bots,
        queue,
        clock,
        newId,
        { pauseAfterFailures: 3 },
        largeLimits({ runsPer24Hours: 5 }),
        notifier
      ),
      repository,
      queue,
      store
    }
  }

  /** A run of the bot, started and taken to the publishing stage. */
  async function published(runs: Runs, final: RunState): Promise<string> {
    const started = await runs.runNow(ANN, BOT_ID)
    const id = started.ok ? started.value.id : ''
    for (const stage of [STAGE.Search, STAGE.Writing]) {
      await runs.begin(id, stage)
      await runs.complete(id, stage)
    }
    await runs.begin(id, STAGE.Publishing)
    await runs.complete(id, STAGE.Publishing, final)
    return id
  }

  it('tell their user of a post published, of one that reached no destination, and of one the language check left out', async () => {
    const { runs, notifier } = await setUp()

    const first = await published(runs, RUN_STATE.Published)
    const second = await published(runs, RUN_STATE.NotDelivered)
    await runs.rejected(second, 'destination-1')
    await runs.rejected('missing', 'destination-1')

    expect(notifier.told.map(({ userId, kind, key }) => [userId, kind, key])).toEqual([
      [ANN.id, 'post.published', `post.published:${first}`],
      [ANN.id, 'post.not_delivered', `post.not_delivered:${second}`],
      [ANN.id, 'post.rejected', `post.rejected:${second}:destination-1`]
    ])
    expect(notifier.told[0]?.params).toMatchObject({
      botId: BOT_ID,
      runId: first,
      botName: expect.any(String) as string
    })
    expect(notifier.admins).toEqual([])
  })

  it('tell of each scheduled run that failed, and of the bot paused after failures in a row, the admins too', async () => {
    const { runs, repository, notifier } = await setUp()

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await runs.startScheduled(BOT_ID)
      const id = [...repository.runs.keys()].at(-1) ?? ''
      await runs.begin(id, STAGE.Search)
      await runs.fail(id, STAGE.Search, 'no sources')
    }

    expect(notifier.told.map(({ kind }) => kind)).toEqual(['run.failed', 'run.failed', 'run.failed', 'bot.paused'])
    expect(notifier.told[0]?.params).toMatchObject({ reason: 'no sources' })
    expect(notifier.admins.map(({ kind }) => kind)).toEqual(['admin.runs_failing'])
  })

  it('start a test run on a day’s window, tell what its limits have left, and look further back', async () => {
    const { runs, repository, queue } = await setUp()
    const sent: unknown[] = []
    await queue.consume(stageQueue(STAGE.Search), ({ payload }) => Promise.resolve(void sent.push(payload.runId)))
    repository.usage = { used: 2, today: 1, widerLeft: 0 }

    const started = await runs.test(ANN, BOT_ID)
    if (!started.ok) throw new Error('not started')
    const { from, to } = started.value.timeWindow ?? { from: clock.now(), to: clock.now() }

    expect(started.value.trigger).toBe(RUN_TRIGGER.Test)
    expect(to.getTime() - from.getTime()).toBe(24 * 60 * 60 * 1000)
    expect(await runs.testUsage(ANN.id)).toEqual({ used: 2, today: 1, widerLeft: 0 })
    expect(await runs.testLimits()).toEqual(DEFAULT_TEST_RUN_LIMITS)
    const further = new Date(from.getTime() - 48 * 60 * 60 * 1000)
    expect((await runs.lookBack(started.value, further)).timeWindow).toEqual({ from: further, to })
    expect((await runs.find(started.value.id))?.timeWindow?.from).toEqual(further)
    expect(await runs.test(ANN, 'unknown')).toEqual({ ok: false, error: { failure: 'not-found' } })
    repository.outcome = 'limit'
    expect((await runs.test(ANN, BOT_ID)).ok).toBe(false)
  })

  it('tell nothing of a preview', async () => {
    const { runs, notifier } = await setUp()
    const started = await runs.preview(ANN, BOT_ID)
    const id = started.ok ? started.value.id : ''

    await runs.begin(id, STAGE.Search)
    await runs.fail(id, STAGE.Search, 'no sources')
    await runs.rejected(id, 'destination-1')

    expect(notifier.told).toEqual([])
  })

  it('start a run now with its window, and send its search to the queue of its stage', async () => {
    const { runs, queue } = await setUp()

    const started = await runs.runNow(ANN, BOT_ID)

    expect(started).toMatchObject({ ok: true, value: { state: 'queued', trigger: 'manual', timeWindow: { to: at } } })
    const run = started.ok ? started.value : null
    expect(queue.sent).toEqual([
      { queue: stageQueue(STAGE.Search).name, payload: { runId: run?.id }, id: `${String(run?.id)}-search` }
    ])
    expect(await runs.runNow({ ...ANN, id: 'bob' }, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect((await runs.list(ANN, BOT_ID)).ok).toBe(true)
    expect(await runs.list({ ...ANN, id: 'bob' }, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
  })

  it("send a run's stages to the queues of the group it started in", async () => {
    const { runs, repository, queue } = await setUp()
    repository.runnerGroup = 'proxy'

    const started = await runs.runNow(ANN, BOT_ID)
    const id = started.ok ? started.value.id : ''
    await runs.begin(id, STAGE.Search)
    await runs.complete(id, STAGE.Search)

    expect(queue.sent.map((job) => job.queue)).toEqual(['proxy.search', 'proxy.writing'])
  })

  it('tell the user once that the runs of 24 hours are used up, and again after a run has started', async () => {
    const { runs, repository, notifier } = await setUp()
    const told = (): number => notifier.told.filter(({ kind }) => kind === NOTIFICATION_KIND.RunsUsedUp).length
    repository.outcome = 'limit'

    await runs.startScheduled(BOT_ID)
    await runs.runNow(ANN, BOT_ID)
    expect(told()).toBe(1)

    repository.outcome = 'start'
    await runs.runNow(ANN, BOT_ID)
    repository.outcome = 'limit'
    await runs.runNow(ANN, BOT_ID)
    expect(told()).toBe(2)
  })

  it("name the skipped run that an admin's refused press left, and none for a refusal that leaves nothing (I-132)", async () => {
    const { runs, repository } = await setUp()
    repository.outcome = 'limit'

    const refused = await runs.runNowByAdmin(ANN, BOT_ID)
    expect(refused).toEqual({ ok: false, error: { failure: 'limit', skippedRunId: expect.any(String) as string } })
    const skippedRunId = refused.ok ? undefined : refused.error.skippedRunId
    expect(repository.runs.get(skippedRunId ?? '')).toMatchObject({ state: 'skipped', skipReason: 'limit' })
    expect(await runs.runNowByAdmin({ ...ANN, id: 'bob' }, BOT_ID)).toEqual({
      ok: false,
      error: { failure: 'not-found' }
    })
  })

  it('send nothing for a run refused at its start', async () => {
    const { runs, repository, queue } = await setUp()
    repository.outcome = 'limit'

    expect(await runs.runNow(ANN, BOT_ID)).toEqual({ ok: false, error: 'limit' })
    await runs.startScheduled(BOT_ID)
    expect(queue.sent).toEqual([])
  })

  it('move a run through its stages, each once, and end it in a state its last stage may end it in', async () => {
    const { runs, repository, queue } = await setUp()
    await runs.startScheduled(BOT_ID)
    const [{ id } = { id: '' }] = [...repository.runs.values()]

    expect(await runs.begin(id, STAGE.Writing)).toBeNull()
    expect((await runs.begin(id, STAGE.Search))?.stages.search).toEqual({
      state: 'running',
      attempts: 1,
      startedAt: at.toISOString()
    })
    expect((await runs.begin(id, STAGE.Search))?.stages.search.attempts).toBe(2)
    expect(await runs.complete(id, STAGE.Search)).toBe(true)
    expect(await runs.begin(id, STAGE.Search)).toBeNull()
    expect(queue.sent.map((job) => job.id)).toEqual([`${id}-search`, `${id}-writing`])
    expect(await runs.begin(id, STAGE.Writing)).toMatchObject({ state: 'writing' })
    await runs.complete(id, STAGE.Writing)
    await runs.begin(id, STAGE.Publishing)
    await expect(runs.complete(id, STAGE.Publishing)).rejects.toThrow(
      'The publishing stage ends a run in published or not_delivered'
    )
    expect(await runs.complete(id, STAGE.Publishing, RUN_STATE.Published)).toBe(true)
    expect(await runs.complete(id, STAGE.Publishing, RUN_STATE.Published)).toBe(false)
    expect(repository.runs.get(id)).toMatchObject({
      state: 'published',
      stages: { publishing: { state: STAGE_STATE.Done } }
    })
    expect(await runs.begin('missing', STAGE.Search)).toBeNull()
    expect(await runs.complete('missing', STAGE.Search)).toBe(false)
  })

  it("end a run of a blocked user at its next stage, skipped, so that it goes no further (I-66's publishing)", async () => {
    const { runs, repository } = await setUp()
    await runs.startScheduled(BOT_ID)
    await runs.startScheduled(BOT_ID)
    const [first = '', second = ''] = [...repository.runs.keys()]
    await runs.begin(first, STAGE.Search)
    await runs.complete(first, STAGE.Search)
    await runs.begin(first, STAGE.Writing)
    await runs.complete(first, STAGE.Writing)
    repository.blocked.add(repository.runs.get(first)?.userId ?? '')

    // The one queued and the one that waits for its publishing both end without beginning a stage
    expect(await runs.begin(second, STAGE.Search)).toBeNull()
    expect(await runs.begin(first, STAGE.Publishing)).toBeNull()

    expect(repository.runs.get(second)).toMatchObject({ state: 'skipped', skipReason: 'paused' })
    expect(repository.runs.get(first)).toMatchObject({ state: 'skipped', skipReason: 'paused' })
    expect(repository.runs.get(first)?.stages.publishing.state).toBe(STAGE_STATE.Waiting)
    // A run that ended is not moved again
    expect(await runs.begin(first, STAGE.Publishing)).toBeNull()
  })

  it('end a run that the writing rejects, and fail one with the stage and its reason', async () => {
    const { runs, repository } = await setUp()
    await runs.runNow(ANN, BOT_ID)
    await runs.runNow(ANN, BOT_ID)
    const [first, second] = [...repository.runs.keys()]

    await runs.begin(String(first), STAGE.Search)
    await runs.complete(String(first), STAGE.Search)
    await runs.begin(String(first), STAGE.Writing)
    await runs.complete(String(first), STAGE.Writing, RUN_STATE.Rejected)
    await runs.begin(String(second), STAGE.Search)
    await runs.fail(String(second), STAGE.Search, 'Tavily refused the key')

    expect(repository.runs.get(String(first))?.state).toBe('rejected')
    expect(repository.runs.get(String(second))).toMatchObject({
      state: 'failed',
      stages: { search: { state: 'failed', error: 'Tavily refused the key' } }
    })
    await runs.fail('missing', STAGE.Search, 'gone')
  })

  it('pause a bot whose scheduled runs failed three times in a row', async () => {
    const { runs, repository, store, queue } = await setUp()

    for (let run = 1; run <= 3; run += 1) {
      await runs.startScheduled(BOT_ID)
      const id = [...repository.runs.keys()].at(-1) ?? ''
      await runs.begin(id, STAGE.Search)
      expect((await store.find(ANN.id, BOT_ID))?.state).toBe('active')
      await runs.fail(id, STAGE.Search, 'the search failed')
    }

    expect(await store.find(ANN.id, BOT_ID)).toMatchObject({ state: 'paused', pauseReason: 'failures' })
    expect(queue.schedules.size).toBe(0)
  })

  it('answer their routes, with the code of a refusal', async () => {
    const { runs, repository } = await setUp()
    const controller = new RunsController(runs)

    expect(await controller.start(ANN, BOT_ID)).toMatchObject({ state: 'queued', timeWindow: { to: at.toISOString() } })
    expect((await controller.list(ANN, BOT_ID)).runs).toHaveLength(1)
    await expect(controller.list(ANN, 'other')).rejects.toMatchObject({ status: 404 })
    repository.outcome = 'limit'
    await expect(controller.start(ANN, BOT_ID)).rejects.toMatchObject({ status: 429, response: { code: 'run_limit' } })
    expect((await controller.list(ANN, BOT_ID)).runs.map((run) => [run.state, run.timeWindow === undefined])).toEqual([
      ['queued', false],
      ['skipped', true]
    ])
    const refusals = new RunsController({
      runNow: () => Promise.resolve({ ok: false, error: 'running' })
    } as unknown as Runs)
    await expect(refusals.start(ANN, BOT_ID)).rejects.toMatchObject({
      status: 409,
      response: { code: 'run_in_progress' }
    })
    for (const [error, code] of [
      ['previewing', 'preview_in_progress'],
      ['blocked', 'bot_owner_blocked'],
      ['deleting', 'bot_owner_deleting'],
      ['no-live-channel', 'no_live_channel'],
      ['channel-off', 'channel_off']
    ] as const) {
      const gone = new RunsController({ runNow: () => Promise.resolve({ ok: false, error }) } as unknown as Runs)
      await expect(gone.start(ANN, BOT_ID)).rejects.toMatchObject({ status: 409, response: { code } })
    }
  })

  it('send a test post to a channel by its route, refused with the code that tells why', async () => {
    const { runs } = await setUp()
    const controller = new ChannelTestController(runs)

    expect(await controller.send(ANN, BOT_ID, 'main', {})).toMatchObject({ state: 'queued', trigger: 'channel_test' })
    await expect(controller.send(ANN, 'other', 'main', {})).rejects.toMatchObject({ status: 404 })
    for (const [error, code] of [
      ['channel-off', 'channel_off'],
      ['running', 'run_in_progress']
    ] as const) {
      const refused = new ChannelTestController({
        testChannel: () => Promise.resolve({ ok: false, error })
      } as unknown as Runs)
      await expect(refused.send(ANN, BOT_ID, 'main', {})).rejects.toMatchObject({ status: 409, response: { code } })
    }
  })

  it('answer a run with the mark of a delivery only when its list read one (I-159)', async () => {
    const { runs, repository } = await setUp()
    const controller = new RunsController(runs)
    const started = await controller.start(ANN, BOT_ID)
    const stored = repository.runs.get(started.id)
    if (stored === undefined) throw new Error('the run is stored')

    repository.runs.set(started.id, { ...stored, delivered: true })

    expect(started).not.toHaveProperty('delivered')
    expect((await controller.list(ANN, BOT_ID)).runs).toEqual([expect.objectContaining({ delivered: true })])
  })

  it('preview a bot by its route, refused as a run is', async () => {
    const { runs, repository } = await setUp()
    const controller = new RunsController(runs)

    expect(await controller.preview(ANN, BOT_ID, {})).toMatchObject({ state: 'queued', trigger: 'preview' })
    await expect(controller.preview(ANN, 'other', {})).rejects.toMatchObject({ status: 404 })
    repository.outcome = 'limit'
    await expect(controller.preview(ANN, BOT_ID, {})).rejects.toMatchObject({
      status: 429,
      response: { code: 'run_limit' }
    })
  })

  it("start on a schedule's tick, consumed by the runner", async () => {
    const { runs, repository, queue } = await setUp()
    await new RunStartConsumer(queue, runs, 'default', ONE_JOB_A_STAGE).onApplicationBootstrap()

    await queue.send(runsQueue(), { botId: BOT_ID, trigger: RUN_TRIGGER.Scheduled }, { id: 'tick' })
    await queue.runPending()

    expect([...repository.runs.values()]).toEqual([expect.objectContaining({ trigger: 'scheduled', state: 'queued' })])
  })
})
