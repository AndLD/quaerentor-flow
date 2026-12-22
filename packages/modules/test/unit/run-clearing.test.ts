import { CLEARING_CONFIRMATION_MINUTES, PUBLISHING_ACTION, stageQueue } from '@quaerentor/contracts'
import { STAGE, succeeded } from '@quaerentor/kernel'
import { CLEARING_REFUSAL, RunClearing } from '../../src/admin-bots/application/run-clearing.js'
import type { Bots } from '../../src/bots/index.js'
import type { RunEraser, RunReports, RunToErase } from '../../src/publishing/index.js'
import type { Runs, StoredRun } from '../../src/runs/index.js'
import { RecordingQueue } from '../support/memory-runs.js'

// The admin's clearing of a run: shown first, confirmed by the same admin within 10 minutes, then a job of the runner.

const idOf = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const OWNER = { id: idOf(900), language: 'en', timeZone: 'UTC' }
const BOT = idOf(1)
const RUN = idOf(7)
const ADMIN = idOf(800)
const start = new Date('2026-12-17T10:00:00Z')
const MINUTE = 60_000

const stored = (state: StoredRun['state']): StoredRun =>
  ({ id: RUN, botId: BOT, runnerGroup: 'alpha', botVersion: 1, state }) as StoredRun

interface Scene {
  clearing: RunClearing
  queue: RecordingQueue
  at: { now: Date }
  state: {
    read: RunToErase | null
    posts: { state: string; messages: { sent: boolean }[] }[]
    others: StoredRun['state'][]
  }
  asked: number[]
}

function setUp(): Scene {
  const queue = new RecordingQueue()
  const at = { now: start }
  const asked: number[] = []
  const state: Scene['state'] = {
    read: {
      runId: RUN,
      botId: BOT,
      state: 'published',
      trigger: 'manual',
      createdAt: start,
      isNewest: true,
      candidates: 12,
      items: 3,
      outlets: { goes: ['a.example'], stays: ['b.example'] }
    },
    posts: [{ state: 'delivered', messages: [{ sent: true }, { sent: true }, { sent: false }] }],
    others: []
  }
  const runs = {
    ofBot: (_owner: unknown, _bot: string, runId: string) =>
      Promise.resolve(runId === RUN ? stored('published') : null),
    list: () => Promise.resolve(succeeded([stored('published'), ...state.others.map(stored)]))
  } as unknown as Runs
  const reports = {
    of: (_owner: unknown, _bot: string, runId: string) =>
      Promise.resolve(
        runId === RUN
          ? {
              run: stored('published'),
              topics: [],
              kept: [],
              posts: state.posts.map((post) => ({ destinationId: 'main', channel: '@c', ...post }))
            }
          : null
      )
  } as unknown as RunReports
  const bots = {
    configurationOf: () => Promise.resolve({ sources: { outlets: { minKeptRuns: 3 } } })
  } as unknown as Bots
  const eraser: RunEraser = {
    read: (_runId, minKeptRuns) => {
      asked.push(minKeptRuns)
      return Promise.resolve(state.read)
    },
    busy: () => Promise.resolve(false),
    emptyUnpublishedBefore: () => Promise.resolve(0),
    erase: () => Promise.reject(new Error('the API never erases: the runner does'))
  }
  const clearing = new RunClearing(runs, bots, reports, eraser, queue, { now: () => at.now })
  return { clearing, queue, at, state, asked }
}

describe("an admin's clearing of a run", () => {
  it('shows the run first, with its post, its counts and its outlets, and changes nothing', async () => {
    const { clearing, queue, asked } = setUp()

    const result = await clearing.clear(ADMIN, OWNER, BOT, RUN, false)

    expect(result).toEqual({
      answer: {
        outcome: 'shown',
        shown: {
          runId: RUN,
          state: 'published',
          trigger: 'manual',
          createdAt: start.toISOString(),
          isNewest: true,
          posts: [{ destinationId: 'main', channel: '@c', state: 'delivered', messages: 2 }],
          candidates: 12,
          items: 3,
          outlets: { goes: ['a.example'], stays: ['b.example'] }
        }
      }
    })
    expect(queue.sent).toEqual([])
    expect(asked).toEqual([3])
  })

  it("is confirmed by the same admin within 10 minutes: a job of the run's runner group, with who asked", async () => {
    const { clearing, queue, at } = setUp()
    await clearing.clear(ADMIN, OWNER, BOT, RUN, false)
    at.now = new Date(start.getTime() + CLEARING_CONFIRMATION_MINUTES * MINUTE)

    const result = await clearing.clear(ADMIN, OWNER, BOT, RUN, true)

    expect(result).toEqual({ answer: { outcome: 'queued', runId: RUN } })
    expect(queue.sent.map(({ queue: name, payload }) => [name, payload])).toEqual([
      [stageQueue(STAGE.Publishing, 'alpha').name, { runId: RUN, action: PUBLISHING_ACTION.Clear, clearedBy: ADMIN }]
    ])
    // The confirmation is used up: asking again shows the run again
    expect(await clearing.clear(ADMIN, OWNER, BOT, RUN, true)).toMatchObject({ answer: { outcome: 'shown' } })
    expect(queue.sent).toHaveLength(1)
  })

  it('shows the run again to another admin, after the 10 minutes, and when the bot or the post changed since', async () => {
    const { clearing, queue, at, state } = setUp()
    await clearing.clear(ADMIN, OWNER, BOT, RUN, false)
    expect(await clearing.clear(idOf(801), OWNER, BOT, RUN, true)).toMatchObject({ answer: { outcome: 'shown' } })

    state.read = state.read && { ...state.read, isNewest: false }
    expect(await clearing.clear(ADMIN, OWNER, BOT, RUN, true)).toMatchObject({ answer: { outcome: 'shown' } })

    state.posts = [{ state: 'deleted', messages: [{ sent: true }] }]
    expect(await clearing.clear(ADMIN, OWNER, BOT, RUN, true)).toMatchObject({
      answer: { outcome: 'shown', shown: { posts: [{ messages: 0 }] } }
    })

    at.now = new Date(start.getTime() + (CLEARING_CONFIRMATION_MINUTES + 1) * MINUTE)
    expect(await clearing.clear(ADMIN, OWNER, BOT, RUN, true)).toMatchObject({ answer: { outcome: 'shown' } })
    expect(queue.sent).toEqual([])
  })

  it("is refused while a run of the bot works, and for a run that is not the bot's", async () => {
    const { clearing, queue, state } = setUp()
    state.others = ['searching']

    expect(await clearing.clear(ADMIN, OWNER, BOT, RUN, true)).toEqual({ refused: CLEARING_REFUSAL.Running })
    expect(await clearing.clear(ADMIN, OWNER, BOT, idOf(8), true)).toEqual({ refused: CLEARING_REFUSAL.NotFound })
    state.others = []
    state.read = null
    expect(await clearing.clear(ADMIN, OWNER, BOT, RUN, true)).toEqual({ refused: CLEARING_REFUSAL.NotFound })
    expect(queue.sent).toEqual([])
  })
})
