import {
  currentContext,
  describeError,
  PassingFailure,
  runInContext,
  type ConsumeOptions,
  type DeadLetter,
  type Delivery,
  type JobQueue,
  type LogContext,
  type QueueCounts,
  type QueueDefinition,
  type QueueMemory,
  type RetryPolicy,
  type Schedule,
  type SendOptions
} from '@quaerentor/kernel'
import { Queue, UnrecoverableError, Worker, type Job, type JobsOptions, type MinimalJob } from 'bullmq'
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
  job: Job
): Promise<void> {
  try {
    const { payload: sent, context } = job.data as Envelope
    const payload = definition.parse(sent)
    const id = String(job.id)
    // A repeated job has no sender: its own id then follows its lines
    await runInContext({ correlationId: id, ...context }, () => handle({ id, payload, attempt: job.attemptsMade + 1 }))
  } catch (error) {
    if (error instanceof PassingFailure) throw error
    throw new UnrecoverableError(describeError(error))
  }
}

/** The adapter of `JobQueue` on BullMQ and Redis: the only code that imports them (record 0004). */
export class BullMqJobQueue implements JobQueue {
  private readonly connection: Redis
  private readonly queues = new Map<string, Queue>()
  private readonly workers: Worker[] = []

  /** `prefix` separates the keys of one service, or of one test worker, on a shared Redis. */
  constructor(
    url: string,
    private readonly prefix = KEY_PREFIX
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
    { concurrency = 1 }: ConsumeOptions = {}
  ): Promise<void> {
    const worker = new Worker(definition.name, (job) => deliver(definition, handle, job), {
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

  async close(): Promise<void> {
    await Promise.all(this.workers.map((worker) => worker.close()))
    await Promise.all([...this.queues.values()].map((queue) => queue.close()))
    await this.connection.quit()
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
