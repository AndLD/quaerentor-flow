/** A queue and the check of its jobs' payloads; the payloads' schemas live in the contracts (record 0004). */
export interface QueueDefinition<Payload> {
  readonly name: string
  readonly parse: (value: unknown) => Payload
}

/** A job that failed for a passing reason is tried again this often, waiting `backoffMs`, then twice as long each time. */
export interface RetryPolicy {
  readonly attempts: number
  readonly backoffMs: number
}

export interface SendOptions {
  /** A second job with the id of one the queue still holds is dropped. Without `:`. */
  readonly id: string
  readonly delayMs?: number
  readonly retry?: RetryPolicy
}

/** A repeated job: a cron pattern read in a time zone. */
export interface Schedule {
  readonly cron: string
  readonly timeZone: string
}

export interface Delivery<Payload> {
  readonly id: string
  readonly payload: Payload
  /** The first try is 1. */
  readonly attempt: number
}

/** A job that will not be tried again, kept for the admins. */
export interface DeadLetter {
  readonly id: string
  readonly payload: unknown
  readonly reason: string
  /** When it failed for good; none where the queue keeps no time. */
  readonly failedAt?: Date
}

/** A job that failed for good, as its queue tells it at once: the queue's name and the name of the error that failed it, never its payload. */
export interface DeadLetterSeen {
  readonly queue: string
  /** The name of the error's class, as `TypeError`, or of the failure that the queue wrapped. */
  readonly kind: string
  readonly at: Date
  /** Sentry's event of the error, when the queue reported it and Sentry is set (task 18.7). */
  readonly event?: string
}

/** How many jobs of a queue wait, work, wait for their time and have failed for good, and how many workers take them. */
export interface QueueCounts {
  readonly waiting: number
  readonly active: number
  readonly delayed: number
  readonly failed: number
  readonly consumers: number
}

/** What a stop did to the jobs at work: how many it gave back to the queue, and how many it left held by their locks. */
export interface QueueStop {
  readonly givenBack: number
  readonly held: number
}

/** The bytes the queue's server holds, and its limit; none where it has no limit. */
export interface QueueMemory {
  readonly used: number
  readonly limit: number | null
}

/**
 * The only failure a queue tries again: a timeout, an overload, a limit of requests. Any other error of a handler sends the job to the dead
 * letters at once (the rule of 0.1.0). `retryAfterMs` is a wait that the other side named.
 */
export class PassingFailure extends Error {
  constructor(
    message: string,
    readonly retryAfterMs?: number
  ) {
    super(message)
    this.name = 'PassingFailure'
  }
}

/** How many jobs of each stage's queue one runner handles at once. */
export type StageConcurrency = Readonly<Record<Stage, number>>

/** What a stop does to a job whose handler has not ended when the wait is over. */
export const AT_STOP = {
  /** The job goes back to the queue at once, and the next worker takes it up from the start of its stage. */
  GiveBack: 'give-back',
  /** The job stays held by its lock, which the queue takes as a stall later: for a handler that may be in the middle of what cannot be done twice. */
  Hold: 'hold'
} as const
export type AtStop = (typeof AT_STOP)[keyof typeof AT_STOP]

export interface ConsumeOptions {
  /** How many jobs of the queue are handled at once; one without it. */
  readonly concurrency?: number
  /** What a stop does to a job still at work after the wait it gives; `AT_STOP.GiveBack` without it. */
  readonly atStop?: AtStop
}

/**
 * The queue of the service (record 0004). A handler must be idempotent: the queue may deliver a job again after a runner stops in the
 * middle of it. It runs in the log context of the code that sent the job, so its lines keep the correlation id.
 */
export interface JobQueue {
  send<Payload>(queue: QueueDefinition<Payload>, payload: Payload, options: SendOptions): Promise<void>
  /** Creates the repeated job of this id, or changes it. */
  schedule<Payload>(
    queue: QueueDefinition<Payload>,
    id: string,
    schedule: Schedule,
    payload: Payload,
    retry?: RetryPolicy
  ): Promise<void>
  unschedule(queue: QueueDefinition<unknown>, id: string): Promise<void>
  /** The ids of the repeated jobs of a queue, to reconcile them with the store. */
  scheduleIds(queue: QueueDefinition<unknown>): Promise<string[]>
  consume<Payload>(
    queue: QueueDefinition<Payload>,
    handle: (delivery: Delivery<Payload>) => Promise<void>,
    options?: ConsumeOptions
  ): Promise<void>
  /** Whether the queue holds a job of this id that a worker has now or will still take: not a finished one, and not a dead letter. */
  holds(queue: QueueDefinition<unknown>, id: string): Promise<boolean>
  /** The dead letters of a queue, the newest first, `limit` of them at most. */
  deadLetters(queue: QueueDefinition<unknown>, limit?: number): Promise<DeadLetter[]>
  counts(queue: QueueDefinition<unknown>): Promise<QueueCounts>
  /** Puts a dead letter back to be tried once more; false when the queue has no dead letter of this id. */
  retryDeadLetter(queue: QueueDefinition<unknown>, id: string): Promise<boolean>
  /** Takes a dead letter out for good; false when the queue has no dead letter of this id. */
  dropDeadLetter(queue: QueueDefinition<unknown>, id: string): Promise<boolean>
  memory(): Promise<QueueMemory>
  /**
   * Tells `listener` of each job of this process's consumers that fails for good (task 18.3: an incident). It is told after the job is failed,
   * and whatever it throws is dropped, so it fails nothing of the queue. A later call takes the place of the earlier listener.
   */
  watchDeadLetters(listener: (letter: DeadLetterSeen) => void): void
  /** Whether the queue's server answers now: what a readiness check asks. */
  isReachable(): Promise<boolean>
  /**
   * The process is stopping: no new job is taken, a job at work is let end for a few seconds, and one still at work is given back to the queue, to be
   * taken up at once by another worker, which is no stall and no try (`AT_STOP`). A second call waits for the first.
   */
  stop(): Promise<QueueStop>
  /** Stops, then closes the connections. */
  close(): Promise<void>
}

/** The stages of a run and the start of one; each runner group has its own queue of each. */
export const STAGE = { Runs: 'runs', Search: 'search', Writing: 'writing', Publishing: 'publishing' } as const

export type Stage = (typeof STAGE)[keyof typeof STAGE]

export const DEFAULT_RUNNER_GROUP = 'default'

/** What a runner group's name may be: it prefixes the names of the group's queues, so it holds no `.` or `:` (record 0002). */
export const RUNNER_GROUP_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/

/** The name of a group's queue of a stage: a runner consumes only the queues of its group (record 0002). */
export const stageQueueName = (stage: Stage, group: string = DEFAULT_RUNNER_GROUP): string => `${group}.${stage}`
