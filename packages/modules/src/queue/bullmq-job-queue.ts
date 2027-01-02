import {
  AT_STOP,
  currentContext,
  describeError,
  failureKindOf,
  NO_ERROR_REPORTER,
  ownFaultOf,
  PassingFailure,
  REPORT_PLACE,
  runInContext,
  runUntilStop,
  StopRequested,
  throwIfStopping,
  type AtStop,
  type ConsumeOptions,
  type DeadLetter,
  type DeadLetterSeen,
  type Delivery,
  type ErrorReporter,
  type JobQueue,
  type LogContext,
  type QueueCounts,
  type QueueDefinition,
  type QueueMemory,
  type QueueStop,
  type RetryPolicy,
  type Schedule,
  type SendOptions
} from '@quaerentor/kernel'
import { randomUUID } from 'node:crypto'
import { Queue, UnrecoverableError, WaitingError, Worker, type Job, type JobsOptions, type MinimalJob } from 'bullmq'
import { Redis } from 'ioredis'
import { KEY_PREFIX } from './key-prefix.js'

const DAY_SECONDS = 24 * 60 * 60
/** Completed jobs stay a day (their result is in the store), failed ones 30: they are the dead letters (record 0004). */
const KEPT = { removeOnComplete: { age: DAY_SECONDS }, removeOnFail: { age: 30 * DAY_SECONDS } }
/** The name of every job: a queue holds one kind. */
const JOB_NAME = 'job'
const BACKOFF = 'exponential-of-passing-failures'
/** The states of a job that a worker has now or will still take. */
const HELD = new Set<string>(['waiting', 'active', 'delayed', 'prioritized', 'waiting-children'])

/** How long a stop lets the jobs at work end by themselves, before it gives back those that have not. */
export const STOP_WAIT_MS = 3_000
/** The longest the whole stop takes, whatever Redis does: a container is given ten seconds (I-192), and the rest of the process stops after it. */
const STOP_LIMIT_MS = 5_000
/** The longest the close of the connection waits for a server that does not answer. */
const QUIT_LIMIT_MS = 1_000

/** The result of `work`, or nothing once `ms` have passed. */
async function within(work: Promise<unknown>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined
  try {
    await Promise.race([work, new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)))])
  } finally {
    clearTimeout(timer)
  }
}

/** A job that a handler of this process has now. */
interface AtWork {
  readonly job: Job
  readonly token: string | undefined
  readonly atStop: AtStop
  /** Settles when its handler ends, however it ends. */
  readonly ended: Promise<void>
  /** Settles when the stop is done with the job (given back, or held); the processor then returns, though its handler may go on. */
  readonly left: Promise<void>
  leave: () => void
  /** Set before the job is put back, so that the late end of its handler touches nothing. */
  handedBack: boolean
  /** The putting back of the job, made once however many ends ask for it. */
  giving?: Promise<void>
  /** Whether the stop has left the job: a handler that ends with `StopRequested` after that gives it back. */
  released: boolean
}

const LEFT = Symbol('left')

const retrying = (retry?: RetryPolicy): JobsOptions =>
  retry ? { attempts: retry.attempts, backoff: { type: BACKOFF, delay: retry.backoffMs } } : {}

/** The wait before the next try: what the other side asked, else the base doubled for each try made. BullMQ marks its arguments optional. */
export function waitBeforeRetry(attemptsMade: number, _type?: string, error?: Error, job?: MinimalJob): number {
  if (error instanceof PassingFailure && error.retryAfterMs !== undefined) return error.retryAfterMs
  const backoff = job?.opts.backoff
  const base = typeof backoff === 'object' ? (backoff.delay ?? 0) : 0
  return base * 2 ** (attemptsMade - 1)
}

/** What a job holds on Redis: the payload, and the log context of its sender. */
interface Envelope {
  readonly payload: unknown
  readonly context: LogContext
}

const envelope = (payload: unknown): Envelope => ({ payload, context: currentContext() })

async function deliver<Payload>(
  definition: QueueDefinition<Payload>,
  handle: (delivery: Delivery<Payload>) => Promise<void>,
  job: Job,
  reporter: ErrorReporter
): Promise<void> {
  try {
    const { payload: sent, context } = job.data as Envelope
    const payload = definition.parse(sent)
    const id = String(job.id)
    // A repeated job has no sender: its own id then follows its lines
    await runInContext({ correlationId: id, ...context }, () => handle({ id, payload, attempt: job.attemptsMade + 1 }))
  } catch (error) {
    if (error instanceof PassingFailure) throw error
    // A job that fails for a reason that is no passing one is a dead letter, and a fault of the code: the error is reported with the correlation id
    // of its work, unless the user's own setup caused it (task 18.3: no incident, and no error of Sentry's month)
    let event: string | null = null
    if (!(error instanceof StopRequested) && ownFaultOf(error) === undefined) {
      // The id of the sender's request when there is one, else a new one: a job's own id may hold an account's (`chat-<user>-…`), which a report never carries
      const correlationId = (job.data as Envelope).context.correlationId ?? randomUUID()
      event = runInContext({ correlationId }, () => reporter.report(error, REPORT_PLACE.Job))
    }
    throw new DeadLetterFailure(describeError(error), error, event)
  }
}

/** The failure that tells BullMQ not to try a job again, with the handler's own error and Sentry's event of it, for the watch of the dead letters. */
class DeadLetterFailure extends UnrecoverableError {
  constructor(
    message: string,
    readonly failure: unknown,
    readonly event: string | null
  ) {
    super(message)
  }
}

/** The adapter of `JobQueue` on BullMQ and Redis: the only code that imports them (record 0004). */
export class BullMqJobQueue implements JobQueue {
  private readonly connection: Redis
  private readonly queues = new Map<string, Queue>()
  private readonly workers: Worker[] = []
  private readonly atWork = new Set<AtWork>()
  /** Aborts when the stop begins: the handlers read it (`stopSignal`) at the points where their work may be taken up again. */
  private readonly stopping = new AbortController()
  private stopped: Promise<QueueStop> | undefined
  /** The ids of the jobs the stop gave back, and of those it left held. */
  private readonly givenBack = new Set<string>()
  private readonly held = new Set<string>()
  private deadLettered: (letter: DeadLetterSeen) => void = () => undefined

  /** `prefix` separates the keys of one service, or of one test worker, on a shared Redis; `stopWaitMs` is how long a stop lets the jobs at work end. */
  constructor(
    url: string,
    private readonly prefix = KEY_PREFIX,
    private readonly stopWaitMs = STOP_WAIT_MS,
    /** Where the errors of the handlers are reported (record 0010). */
    private readonly reporter: ErrorReporter = NO_ERROR_REPORTER
  ) {
    // A worker blocks on Redis until a job comes, so its requests have no limit of retries
    this.connection = new Redis(url, { maxRetriesPerRequest: null })
  }

  async send<Payload>(definition: QueueDefinition<Payload>, payload: Payload, options: SendOptions): Promise<void> {
    await this.queue(definition.name).add(JOB_NAME, envelope(payload), {
      jobId: options.id,
      ...(options.delayMs !== undefined && { delay: options.delayMs }),
      ...retrying(options.retry),
      ...KEPT
    })
  }

  async schedule<Payload>(
    definition: QueueDefinition<Payload>,
    id: string,
    { cron, timeZone }: Schedule,
    payload: Payload,
    retry?: RetryPolicy
  ): Promise<void> {
    await this.queue(definition.name).upsertJobScheduler(
      id,
      { pattern: cron, tz: timeZone },
      { name: JOB_NAME, data: { payload, context: {} }, opts: { ...retrying(retry), ...KEPT } }
    )
  }

  async unschedule(definition: QueueDefinition<unknown>, id: string): Promise<void> {
    await this.queue(definition.name).removeJobScheduler(id)
  }

  async scheduleIds(definition: QueueDefinition<unknown>): Promise<string[]> {
    const schedulers = await this.queue(definition.name).getJobSchedulers()
    return schedulers.map((scheduler) => scheduler.key)
  }

  async consume<Payload>(
    definition: QueueDefinition<Payload>,
    handle: (delivery: Delivery<Payload>) => Promise<void>,
    { concurrency = 1, atStop = AT_STOP.GiveBack }: ConsumeOptions = {}
  ): Promise<void> {
    const worker = new Worker(definition.name, (job, token) => this.work(definition, handle, job, token, atStop), {
      connection: this.connection,
      prefix: this.prefix,
      concurrency,
      settings: { backoffStrategy: waitBeforeRetry }
    })
    this.workers.push(worker)
    await worker.waitUntilReady()
  }

  async holds(definition: QueueDefinition<unknown>, id: string): Promise<boolean> {
    const state = await (await this.queue(definition.name).getJob(id))?.getState()
    return state !== undefined && HELD.has(state)
  }

  async deadLetters(definition: QueueDefinition<unknown>, limit?: number): Promise<DeadLetter[]> {
    const failed = await this.queue(definition.name).getFailed(0, limit === undefined ? -1 : limit - 1)
    return failed.map((job) => ({
      id: String(job.id),
      payload: (job.data as Envelope).payload,
      reason: job.failedReason,
      ...(job.finishedOn !== undefined && { failedAt: new Date(job.finishedOn) })
    }))
  }

  async counts(definition: QueueDefinition<unknown>): Promise<QueueCounts> {
    const queue = this.queue(definition.name)
    const [jobs, consumers] = await Promise.all([
      queue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
      queue.getWorkersCount()
    ])
    // BullMQ answers every state it is asked for
    const count = (state: string): number => Number(jobs[state])
    return {
      waiting: count('waiting'),
      active: count('active'),
      delayed: count('delayed'),
      failed: count('failed'),
      consumers
    }
  }

  async retryDeadLetter(definition: QueueDefinition<unknown>, id: string): Promise<boolean> {
    const job = await this.failedJob(definition, id)
    await job?.retry()
    return job !== undefined
  }

  async dropDeadLetter(definition: QueueDefinition<unknown>, id: string): Promise<boolean> {
    const job = await this.failedJob(definition, id)
    await job?.remove()
    return job !== undefined
  }

  watchDeadLetters(listener: (letter: DeadLetterSeen) => void): void {
    this.deadLettered = listener
  }

  async memory(): Promise<QueueMemory> {
    const info = await this.connection.info('memory')
    const bytes = (name: string): number => Number(new RegExp(`^${name}:(\\d+)`, 'm').exec(info)?.[1])
    // A limit of 0 is Redis's way to say it has none
    return { used: bytes('used_memory'), limit: bytes('maxmemory') || null }
  }

  async isReachable(): Promise<boolean> {
    // While it reconnects, a command would wait for the server instead of failing
    if (this.connection.status !== 'ready') return false
    try {
      await this.connection.ping()
      return true
    } catch {
      return false
    }
  }

  /** Drops the connection at once, without waiting for a server that never answered. */
  disconnect(): Promise<void> {
    this.connection.disconnect()
    return Promise.resolve()
  }

  stop(): Promise<QueueStop> {
    this.stopped ??= this.stopWorkers()
    return this.stopped
  }

  async close(): Promise<void> {
    await this.stop()
    await within(Promise.all([...this.queues.values()].map((queue) => queue.close())), QUIT_LIMIT_MS)
    // A connection that is dropped already has nothing to quit
    await within(
      this.connection.quit().catch(() => undefined),
      QUIT_LIMIT_MS
    )
    this.connection.disconnect()
  }

  /**
   * Runs the handler of a job, which the stop may end in three ways. The handler ends by itself: nothing is different. It ends with
   * `StopRequested`, at a point where its work may be taken up again: the job is given back. It is still at work when the wait of the stop
   * is over: the stop gives the job back (unless the queue holds its jobs at a stop), the processor returns at once, and the handler goes on in a
   * process that ends soon. BullMQ is told to leave the job as it is by the error it documents for a job moved out of its active state
   * (`WaitingError`).
   */
  private async work<Payload>(
    definition: QueueDefinition<Payload>,
    handle: (delivery: Delivery<Payload>) => Promise<void>,
    job: Job,
    token: string | undefined,
    atStop: AtStop
  ): Promise<void> {
    let end = (): void => undefined
    let leave = (): void => undefined
    const entry: AtWork = {
      job,
      token,
      atStop,
      ended: new Promise<void>((resolve) => (end = resolve)),
      left: new Promise<void>((resolve) => (leave = resolve)),
      leave: () => {
        entry.released = true
        leave()
      },
      handedBack: false,
      released: false
    }
    this.atWork.add(entry)
    // A job that a worker took as the stop began is not started: the first point of a stop ends it. `deliver` fails only with an error
    const handling = runUntilStop(this.stopping.signal, async () => {
      throwIfStopping()
      await deliver(definition, handle, job, this.reporter)
    })
    // Never rejects: it settles with the error of the handler, if any
    const finished = handling.then(
      () => undefined,
      (error: unknown) => error as Error
    )
    void finished.then(async (error) => {
      this.atWork.delete(entry)
      end()
      // A handler that the stop left behind and that ends at a point where its work may be taken up again: the job goes back now
      if (entry.released && !entry.handedBack && error instanceof StopRequested) await this.giveBack(entry)
    })
    const result = await Promise.race([finished, entry.left.then(() => LEFT)])
    // The stop has put the job back already, or is putting it back
    if (result === LEFT || entry.handedBack) throw new WaitingError()
    if (result instanceof StopRequested) {
      await this.giveBack(entry)
      throw new WaitingError()
    }
    if (result instanceof Error) {
      // The last try, or a failure that is tried no more: the job is a dead letter once it is thrown
      if (result instanceof UnrecoverableError || job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        this.tellDeadLetter(definition.name, result)
      }
      throw result
    }
  }

  /**
   * Tells the watcher of a dead letter, by the handler's own error and with Sentry's event of it, so that the incident reports nothing again;
   * what the user's own setup caused is told of no more. What the watcher throws stays with it.
   */
  private tellDeadLetter(queue: string, error: Error): void {
    const failure = error instanceof DeadLetterFailure ? error.failure : error
    if (ownFaultOf(failure) !== undefined) return
    const event = error instanceof DeadLetterFailure ? error.event : null
    try {
      this.deadLettered({ queue, kind: failureKindOf(failure), at: new Date(), ...(event !== null && { event }) })
    } catch {
      // The watcher's failure fails nothing of the queue
    }
  }

  /** Puts a job at work back to the queue, at the front of its line, with no stall and no try counted. A job whose lock is lost stays as it is. */
  private giveBack(entry: AtWork): Promise<void> {
    entry.giving ??= this.moveBack(entry)
    return entry.giving
  }

  private async moveBack(entry: AtWork): Promise<void> {
    entry.handedBack = true
    const id = String(entry.job.id)
    try {
      await entry.job.moveToWait(entry.token)
      this.givenBack.add(id)
      this.held.delete(id)
    } catch {
      // The lock was lost already: the queue takes the job as stalled, as it would have
      this.held.add(id)
    } finally {
      entry.leave()
    }
  }

  private async stopWorkers(): Promise<QueueStop> {
    // A failure of Redis ends the stop as its time does: the process goes on to end, and the jobs left are the queue's stalled ones
    await within(
      this.stopWorkersUnbounded().catch(() => undefined),
      STOP_LIMIT_MS
    )
    return { givenBack: this.givenBack.size, held: this.held.size }
  }

  /** No worker takes a new job from here on, the jobs at work are let end for a few seconds, and those left are given back. */
  private async stopWorkersUnbounded(): Promise<void> {
    await Promise.all(this.workers.map((worker) => worker.pause(true)))
    this.stopping.abort()
    await this.settle()
    // Every processor has returned, so this waits for no handler: it ends the blocked wait for a job, and a job that the wait took meanwhile is
    // given back by `work`, which sees the stop, before the workers are done
    await Promise.all(this.workers.map((worker) => worker.close()))
  }

  /** Lets the jobs at work end for the wait of the stop, then gives back those whose handler has not ended, and leaves the held ones to their locks. */
  private async settle(): Promise<void> {
    await within(Promise.all([...this.atWork].map(({ ended }) => ended)), this.stopWaitMs)
    const unended = [...this.atWork]
    for (const entry of unended.filter(({ atStop }) => atStop === AT_STOP.Hold)) {
      this.held.add(String(entry.job.id))
      entry.leave()
    }
    await Promise.all(unended.filter(({ atStop }) => atStop !== AT_STOP.Hold).map((entry) => this.giveBack(entry)))
  }

  private async failedJob(definition: QueueDefinition<unknown>, id: string): Promise<Job | undefined> {
    const job = await this.queue(definition.name).getJob(id)
    return job !== undefined && (await job.isFailed()) ? (job as Job) : undefined
  }

  private queue(name: string): Queue {
    const existing = this.queues.get(name)
    if (existing) return existing
    const queue = new Queue(name, { connection: this.connection, prefix: this.prefix })
    this.queues.set(name, queue)
    return queue
  }
}
