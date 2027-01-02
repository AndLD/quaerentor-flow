import type { TestUsage } from '../../src/runs/index.js'
import {
  DEFAULT_RUNNER_GROUP,
  FINISHED_RUN_STATES,
  type DeadLetter,
  type Delivery,
  type JobQueue,
  type ConsumeOptions,
  type QueueCounts,
  type DeadLetterSeen,
  type QueueMemory,
  type QueueStop,
  type QueueDefinition,
  REVIEW_STATE,
  RUN_STATE,
  RUN_TRIGGER,
  STAGE_STATE,
  SKIP_REASON,
  type RunState,
  type Schedule,
  type SkipReason,
  type SendOptions
} from '@quaerentor/kernel'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import {
  RUN_FAILURE,
  type CandidateRecord,
  type JudgedCandidate,
  JudgedCandidateRecord,
  type KeptHost,
  type StoredRun
} from '../../src/runs/index.js'
import type {
  NewReview,
  ReviewDecision,
  RunRepository,
  StartOutcome,
  StartRequest
} from '../../src/runs/application/run-repository.js'
import { WAITING_STAGES, type StageRecord } from '../../src/runs/domain/run-flow.js'

/** The user of the runs in memory. */
const USER_ID = '00000000-0000-4000-8000-00000000000a'

/** A queue that keeps what was scheduled and sent, as the tests read it, and runs the rest in memory. */
export class RecordingQueue implements JobQueue {
  readonly schedules = new Map<string, { queue: string; schedule: Schedule; payload: unknown }>()
  /** The queues that were consumed, in order, and the options each was consumed with. */
  readonly consumed: { queue: string; options: ConsumeOptions | undefined }[] = []
  readonly sent: { queue: string; payload: unknown; id: string; delayMs?: number }[] = []
  private readonly inner = new InMemoryJobQueue()

  schedule<Payload>(queue: QueueDefinition<Payload>, id: string, schedule: Schedule, payload: Payload): Promise<void> {
    this.schedules.set(id, { queue: queue.name, schedule, payload })
    return Promise.resolve()
  }

  unschedule(_queue: QueueDefinition<unknown>, id: string): Promise<void> {
    this.schedules.delete(id)
    return Promise.resolve()
  }

  scheduleIds(): Promise<string[]> {
    return Promise.resolve([...this.schedules.keys()])
  }

  send<Payload>(queue: QueueDefinition<Payload>, payload: Payload, options: SendOptions): Promise<void> {
    this.sent.push({
      queue: queue.name,
      payload,
      id: options.id,
      ...(options.delayMs !== undefined && { delayMs: options.delayMs })
    })
    return this.inner.send(queue, payload, options)
  }

  consume<Payload>(
    queue: QueueDefinition<Payload>,
    handle: (delivery: Delivery<Payload>) => Promise<void>,
    options?: ConsumeOptions
  ): Promise<void> {
    this.consumed.push({ queue: queue.name, options })
    return this.inner.consume(queue, handle)
  }

  runPending(): Promise<void> {
    return this.inner.runPending()
  }

  holds(queue: QueueDefinition<unknown>, id: string): Promise<boolean> {
    return this.inner.holds(queue, id)
  }

  deadLetters(): Promise<DeadLetter[]> {
    return Promise.resolve([])
  }

  counts(queue: QueueDefinition<unknown>): Promise<QueueCounts> {
    return this.inner.counts(queue)
  }

  retryDeadLetter(queue: QueueDefinition<unknown>, id: string): Promise<boolean> {
    return this.inner.retryDeadLetter(queue, id)
  }

  dropDeadLetter(queue: QueueDefinition<unknown>, id: string): Promise<boolean> {
    return this.inner.dropDeadLetter(queue, id)
  }

  memory(): Promise<QueueMemory> {
    return this.inner.memory()
  }

  watchDeadLetters(listener: (letter: DeadLetterSeen) => void): void {
    this.inner.watchDeadLetters(listener)
  }

  isReachable(): Promise<boolean> {
    return Promise.resolve(true)
  }

  stop(): Promise<QueueStop> {
    return this.inner.stop()
  }

  close(): Promise<void> {
    return Promise.resolve()
  }
}

/** The runs in memory: the rules of the start's transaction without its locks, which the integration tests hold. */
export class MemoryRuns implements RunRepository {
  readonly runs = new Map<string, StoredRun>()
  outcome: 'start' | 'limit' = 'start'
  /** The group of the bot whose run starts. */
  runnerGroup = DEFAULT_RUNNER_GROUP

  start(request: StartRequest): Promise<StartOutcome> {
    const run: StoredRun = {
      id: request.runId,
      botId: request.botId,
      userId: USER_ID,
      botVersion: 1,
      runnerGroup: this.runnerGroup,
      trigger: request.trigger,
      ...(request.byAdmin && { byAdmin: request.byAdmin }),
      state: this.outcome === 'start' ? RUN_STATE.Queued : RUN_STATE.Skipped,
      ...(this.outcome === 'start' ? { timeWindow: request.windowOf(null, 24) } : { skipReason: SKIP_REASON.Limit }),
      stages: WAITING_STAGES,
      createdAt: request.at,
      updatedAt: request.at
    }
    this.runs.set(run.id, run)
    return Promise.resolve(this.outcome === 'start' ? { run } : { refused: RUN_FAILURE.Limit, run })
  }

  /** What the test runs' limits have used; a test sets it. */
  usage: TestUsage = { used: 0, today: 0, widerLeft: 0 }

  testUsage(): Promise<TestUsage> {
    return Promise.resolve(this.usage)
  }

  lookBackTo(runId: string, from: Date): Promise<void> {
    const run = this.runs.get(runId)
    if (run?.timeWindow) this.runs.set(runId, { ...run, timeWindow: { ...run.timeWindow, from } })
    return Promise.resolve()
  }

  unfinishedBefore(before: Date): Promise<StoredRun[]> {
    return Promise.resolve(
      [...this.runs.values()].filter((run) => !FINISHED_RUN_STATES.includes(run.state) && run.updatedAt < before)
    )
  }

  find(runId: string): Promise<StoredRun | null> {
    return Promise.resolve(this.runs.get(runId) ?? null)
  }

  list(botId: string): Promise<StoredRun[]> {
    return Promise.resolve([...this.runs.values()].filter((run) => run.botId === botId))
  }

  move(
    runId: string,
    change: {
      from: readonly RunState[]
      to: RunState
      stage: 'search' | 'writing' | 'publishing'
      record: StageRecord
      at: Date
      attempts?: number
      skipReason?: SkipReason
      review?: NewReview
    }
  ): Promise<StoredRun | null> {
    const run = this.runs.get(runId)
    const claimed = change.attempts === undefined || run?.stages[change.stage].attempts === change.attempts
    if (!run || !change.from.includes(run.state) || !claimed) return Promise.resolve(null)
    const moved = {
      ...run,
      state: change.to,
      stages: { ...run.stages, [change.stage]: change.record },
      updatedAt: change.at,
      ...(change.skipReason && { skipReason: change.skipReason }),
      ...(change.review && {
        review: {
          state: REVIEW_STATE.Waiting,
          waitHours: change.review.waitHours,
          noExpiry: change.review.noExpiry,
          atEnd: change.review.atEnd,
          freeItems: change.review.freeItems,
          itemsFreed: false,
          edited: false,
          ...(change.review.expiresAt && { expiresAt: change.review.expiresAt }),
          ...(change.review.remindAt && { remindAt: change.review.remindAt })
        }
      })
    }
    this.runs.set(runId, moved)
    return Promise.resolve(moved)
  }

  /** The items of the runs whose posts were dropped with their items freed, as a test reads them. */
  readonly freed = new Set<string>()

  decideReview(runId: string, decision: ReviewDecision): Promise<StoredRun | null> {
    const run = this.runs.get(runId)
    const { review } = run ?? {}
    if (!run || review?.state !== REVIEW_STATE.Waiting) return Promise.resolve(null)
    const byWait = decision.outcome === 'publish-at-end' || decision.outcome === 'expire'
    const timeUp = review.expiresAt !== undefined && review.expiresAt <= decision.at
    if (byWait !== timeUp) return Promise.resolve(null)
    const published = decision.outcome === 'publish' || decision.outcome === 'publish-at-end'
    const dropped = !published
    const freed = dropped && review.freeItems && review.atEnd === 'drop'
    if (freed) this.freed.add(runId)
    const decided: StoredRun = {
      ...run,
      state: published ? RUN_STATE.Writing : decision.outcome === 'expire' ? RUN_STATE.Expired : RUN_STATE.Discarded,
      updatedAt: decision.at,
      review: {
        ...review,
        state: published
          ? REVIEW_STATE.Published
          : decision.outcome === 'expire'
            ? REVIEW_STATE.Expired
            : REVIEW_STATE.Discarded,
        decidedAt: decision.at,
        itemsFreed: freed,
        ...('by' in decision && { decidedBy: decision.by }),
        ...(decision.outcome === 'publish' && { edited: decision.edited, edits: decision.edits })
      }
    }
    this.runs.set(runId, decided)
    return Promise.resolve(decided)
  }

  dueReviews(at: Date, limit: number): Promise<StoredRun[]> {
    return Promise.resolve(
      [...this.runs.values()]
        .filter(
          ({ review }) =>
            review?.state === REVIEW_STATE.Waiting && review.expiresAt !== undefined && review.expiresAt <= at
        )
        .slice(0, limit)
    )
  }

  claimReminders(at: Date, limit: number): Promise<StoredRun[]> {
    const claimed: StoredRun[] = []
    for (const run of this.runs.values()) {
      const { review } = run
      if (claimed.length >= limit) break
      if (review?.state !== REVIEW_STATE.Waiting || review.remindAt === undefined || review.remindedAt !== undefined)
        continue
      if (review.remindAt > at) continue
      const reminded = { ...run, review: { ...review, remindedAt: at } }
      this.runs.set(run.id, reminded)
      claimed.push(reminded)
    }
    return Promise.resolve(claimed)
  }

  /** The users a test blocked. */
  readonly blocked = new Set<string>()

  isBlocked(userId: string): Promise<boolean> {
    return Promise.resolve(this.blocked.has(userId))
  }

  readonly candidates = new Map<string, CandidateRecord[]>()

  foundOfScheduledRuns(botId: string, since: Date): Promise<number[]> {
    return Promise.resolve(
      [...this.runs.values()]
        .filter(
          (run) =>
            run.botId === botId &&
            run.trigger === RUN_TRIGGER.Scheduled &&
            run.createdAt >= since &&
            run.stages.search.state === STAGE_STATE.Done
        )
        .sort((one, other) => other.createdAt.getTime() - one.createdAt.getTime())
        .map((run) => this.candidates.get(run.id)?.length ?? 0)
    )
  }

  replaceCandidates(runId: string, candidates: readonly CandidateRecord[]): Promise<void> {
    this.candidates.set(runId, [...candidates])
    return Promise.resolve()
  }

  candidatesOf(runId: string): Promise<JudgedCandidateRecord[]> {
    return Promise.resolve(this.candidates.get(runId) ?? [])
  }

  /** What became of the candidates of each run, as it was told last. */
  readonly judged = new Map<string, readonly JudgedCandidate[]>()

  judgeCandidates(runId: string, judged: readonly JudgedCandidate[]): Promise<void> {
    this.judged.set(runId, judged)
    return Promise.resolve()
  }

  /** The hosts that the runs kept news of; a test sets them. */
  kept: KeptHost[] = []

  cutoffsOfCandidates: Date[] = []

  deleteCandidatesBefore(cutoff: Date): Promise<number> {
    this.cutoffsOfCandidates.push(cutoff)
    return Promise.resolve(this.cleaned)
  }

  cleaned = 0

  keptHosts(): Promise<KeptHost[]> {
    return Promise.resolve(this.kept)
  }

  newestScheduledStates(botId: string, count: number): Promise<RunState[]> {
    return Promise.resolve(
      [...this.runs.values()]
        .filter((run) => run.botId === botId && run.trigger === RUN_TRIGGER.Scheduled)
        .reverse()
        .slice(0, count)
        .map((run) => run.state)
    )
  }
}
