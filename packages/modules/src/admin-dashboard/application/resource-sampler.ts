import { USAGE_SAMPLE_SECONDS } from '@quaerentor/contracts'
import { type Clock, describeError, type JobQueue, type Logger, type ResourceSamples } from '@quaerentor/kernel'
import type { DashboardStore } from './dashboard-store.js'
import type { Machine } from './machine.js'

export const RESOURCE_SAMPLER = Symbol('ResourceSampler')

/** The database's size is read once an hour, so that watching does not keep an idle database at work (record 0003). */
export const DATABASE_READING_MS = 60 * 60 * 1000

/**
 * The sampler of the use of resources (task 13.17), in the API's process: every 10 seconds it takes the queue's memory and the server's memory
 * and disk, and the database's size once an hour (between two readings the sample holds the last), and keeps the sample in the queue's
 * server. A figure that cannot be read is left out of the sample, and a server that does not answer loses the sample, never the process.
 */
export class ResourceSampler {
  private timer: NodeJS.Timeout | undefined
  private taking = false
  private database: { readonly bytes: number; readonly at: number } | undefined

  constructor(
    private readonly samples: Pick<ResourceSamples, 'record'>,
    private readonly store: Pick<DashboardStore, 'databaseBytes'>,
    private readonly queue: Pick<JobQueue, 'memory'>,
    private readonly machine: Machine,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  /** Takes a sample now and every 10 seconds on; a second call changes nothing. */
  start(): void {
    if (this.timer !== undefined) return
    void this.take()
    // The process may end while the timer waits
    this.timer = setInterval(() => void this.take(), USAGE_SAMPLE_SECONDS * 1000).unref()
  }

  stop(): void {
    clearInterval(this.timer)
    this.timer = undefined
  }

  /** Nest calls it when the app closes. */
  onModuleDestroy(): void {
    this.stop()
  }

  /** One sample; a sample still being taken is not taken twice. */
  async take(): Promise<void> {
    if (this.taking) return
    this.taking = true
    try {
      const at = this.clock.now()
      const [database, queue, memory, disk] = await Promise.all([
        this.databaseBytes(at.getTime()),
        this.queue.memory().then(
          ({ used }) => used,
          () => null
        ),
        this.machine.memory().then(
          ({ used }) => used,
          () => null
        ),
        this.machine.disk().then(
          ({ used }) => used,
          () => null
        )
      ])
      await this.samples.record({ at, values: [database, queue, memory, disk] })
    } catch (error) {
      this.log.warn({ error: describeError(error) }, 'A sample of the use of resources was lost')
    } finally {
      this.taking = false
    }
  }

  private async databaseBytes(now: number): Promise<number | null> {
    if (this.database === undefined || now - this.database.at >= DATABASE_READING_MS) {
      try {
        this.database = { bytes: await this.store.databaseBytes(), at: now }
      } catch {
        // Not read: it is tried again at the next sample, and the last reading is held meanwhile
      }
    }
    return this.database?.bytes ?? null
  }
}
