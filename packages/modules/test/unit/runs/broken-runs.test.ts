import { stageQueue } from '@quaerentor/contracts'
import { FINISHED_RUN_STATES, NOTIFICATION_KIND, RUN_STATE, type RunState, STAGE } from '@quaerentor/kernel'
import { jest } from '@jest/globals'
import { createLogger } from '../../../src/logging/index.js'
import { BotSchedules } from '../../../src/bots/application/bot-schedules.js'
import { Bots } from '../../../src/bots/index.js'
import { type BrokenPublishing, BrokenRuns, Runs } from '../../../src/runs/index.js'
import { MemoryBots } from '../../support/memory-bots.js'
import { MemoryRuns, RecordingQueue } from '../../support/memory-runs.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { largeLimits } from '../../support/plans/no-limits.js'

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
const MINUTE = 60_000
const HOUR = 60 * MINUTE

type LosableStage = typeof STAGE.Search | typeof STAGE.Writing | typeof STAGE.Publishing

interface SetUp {
  readonly runs: Runs
  readonly runId: string
  readonly queue: RecordingQueue
  readonly memory: MemoryRuns
  readonly notifier: RecordingNotifier
  /** Works the jobs sent so far, so that the queue holds none of them; a stage whose handler fails leaves a dead letter. */
  readonly lose: (...stages: LosableStage[]) => Promise<void>
  readonly recoverAfter: (ms: number) => Promise<void>
  readonly state: () => RunState | undefined
}

async function setUp(publishing: Partial<BrokenPublishing> = {}): Promise<SetUp> {
  let now = new Date('2026-12-12T10:00:00Z').getTime()
  let ids = 0
  const clock = { now: () => new Date(now) }
  const queue = new RecordingQueue()
  const bots = new Bots(new MemoryBots(), new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
  await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
  const memory = new MemoryRuns()
  const notifier = new RecordingNotifier()
  const runs = new Runs(
    memory,
    bots,
    queue,
    clock,
    () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    { pauseAfterFailures: 3 },
    largeLimits({ runsPer24Hours: 50 }),
    notifier
  )
  const broken = new BrokenRuns(runs, queue, clock, createLogger({ service: 'runner', level: 'silent' }), {
    posted: () => Promise.resolve(false),
    tellPartly: () => Promise.resolve(),
    laterJobsOf: () => [],
    ...publishing
  })
  const started = await runs.runNow(ANN, BOT_ID)
  const runId = started.ok ? started.value.id : ''
  const lose = async (...stages: LosableStage[]): Promise<void> => {
    for (const stage of stages)
      await queue.consume(stageQueue(stage), () => Promise.reject(new Error('the database is down')))
    await queue.runPending()
  }
  return {
    runs,
    runId,
    queue,
    memory,
    notifier,
    lose,
    recoverAfter: async (ms: number): Promise<void> => {
      now += ms
      await broken.recover()
    },
    state: (): RunState | undefined => memory.runs.get(runId)?.state
  }
}

const told = (notifier: RecordingNotifier): string[] => notifier.told.map(({ kind }) => kind)

describe('a run that broke off (I-107)', () => {
  it('is failed, and its user told, when the end of its stage could not be recorded', async () => {
    const { runs, runId, notifier, lose, recoverAfter, state, memory } = await setUp()
    await runs.begin(runId, STAGE.Search)
    await lose(STAGE.Search)

    await recoverAfter(31 * MINUTE)

    expect(state()).toBe(RUN_STATE.Failed)
    expect(memory.runs.get(runId)?.stages.search.error).toContain('broke off')
    expect(told(notifier)).toContain(NOTIFICATION_KIND.RunFailed)
    expect(FINISHED_RUN_STATES).toContain(state())
  })

  it('goes on when the job of its next stage was never sent, even after that job failed once', async () => {
    const { runs, runId, queue, lose, recoverAfter, state } = await setUp()
    await lose(STAGE.Search)
    await runs.begin(runId, STAGE.Search)
    jest.spyOn(queue, 'send').mockRejectedValueOnce(new Error('Redis is down'))
    await expect(runs.complete(runId, STAGE.Search)).rejects.toThrow('Redis is down')

    await recoverAfter(11 * MINUTE)

    expect(await queue.holds(stageQueue(STAGE.Writing), `${runId}-writing`)).toBe(true)
    await lose(STAGE.Writing)
    await recoverAfter(11 * MINUTE)
    expect(await queue.holds(stageQueue(STAGE.Writing), `${runId}-writing`)).toBe(true)
    expect(state()).toBe(RUN_STATE.Searching)
  })

  it('sends the search of a run that was never queued', async () => {
    const { runId, queue, lose, recoverAfter } = await setUp()
    await lose(STAGE.Search)

    await recoverAfter(11 * MINUTE)

    expect(await queue.holds(stageQueue(STAGE.Search), `${runId}-search`)).toBe(true)
  })

  it('fails, and does not publish old news, when it stopped between two stages long ago', async () => {
    const { runs, runId, queue, lose, recoverAfter, state, notifier } = await setUp()
    await lose(STAGE.Search)
    await runs.begin(runId, STAGE.Search)
    jest.spyOn(queue, 'send').mockRejectedValueOnce(new Error('Redis is down'))
    await expect(runs.complete(runId, STAGE.Search)).rejects.toThrow()

    await recoverAfter(7 * HOUR)

    expect(state()).toBe(RUN_STATE.Failed)
    expect(told(notifier)).toContain(NOTIFICATION_KIND.RunFailed)
    expect(await queue.holds(stageQueue(STAGE.Writing), `${runId}-writing`)).toBe(false)
  })

  it('is left alone while the queue holds its job, or while it moved just now', async () => {
    const held = await setUp()
    await held.runs.begin(held.runId, STAGE.Search)
    await held.recoverAfter(7 * HOUR)
    expect(held.state()).toBe(RUN_STATE.Searching)

    const fresh = await setUp()
    await fresh.runs.begin(fresh.runId, STAGE.Search)
    await fresh.lose(STAGE.Search)
    await fresh.recoverAfter(29 * MINUTE)
    expect(fresh.state()).toBe(RUN_STATE.Searching)
  })

  it('ends published when its post is out, and is left alone while the sending of the rest waits', async () => {
    const atPublishing = async (publishing: Partial<BrokenPublishing>): Promise<SetUp> => {
      const set = await setUp(publishing)
      await set.lose(STAGE.Search, STAGE.Writing)
      for (const stage of [STAGE.Search, STAGE.Writing] as const) {
        await set.runs.begin(set.runId, stage)
        await set.runs.complete(set.runId, stage)
      }
      await set.runs.begin(set.runId, STAGE.Publishing)
      await set.lose(STAGE.Publishing)
      return set
    }
    const out = await atPublishing({ posted: () => Promise.resolve(true) })
    await out.recoverAfter(31 * MINUTE)
    expect(out.state()).toBe(RUN_STATE.Published)

    const waiting = await atPublishing({ laterJobsOf: (runId) => [`${runId}-rest`] })
    await waiting.queue.send(stageQueue(STAGE.Publishing), { runId: waiting.runId }, { id: `${waiting.runId}-rest` })
    await waiting.recoverAfter(31 * MINUTE)
    expect(waiting.state()).toBe(RUN_STATE.Publishing)
  })

  it('ends a resend that broke off by what reached the channels', async () => {
    const { runs, runId, lose, recoverAfter, state, memory } = await setUp()
    await lose(STAGE.Search, STAGE.Writing, STAGE.Publishing)
    for (const stage of [STAGE.Search, STAGE.Writing] as const) {
      await runs.begin(runId, stage)
      await runs.complete(runId, stage)
    }
    await runs.begin(runId, STAGE.Publishing)
    await runs.complete(runId, STAGE.Publishing, RUN_STATE.NotDelivered)
    await runs.beginResend(runId, 'resend-1')

    // The publishing job of the run is done with, and the resend's is gone
    await lose()

    await recoverAfter(31 * MINUTE)

    expect(state()).toBe(RUN_STATE.NotDelivered)
    expect(memory.runs.get(runId)?.stages.publishing.state).toBe('done')
  })

  it('goes on with the maintenance when the runs cannot be listed', async () => {
    const { memory, recoverAfter } = await setUp()
    jest.spyOn(memory, 'unfinishedBefore').mockRejectedValueOnce(new Error('the database is down'))

    await expect(recoverAfter(11 * MINUTE)).resolves.toBeUndefined()
  })
})
