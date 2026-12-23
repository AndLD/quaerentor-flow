import { type AdminQueues, FAILED_JOBS_LISTED, FAILED_JOBS_PER_PRESS, queuesOfService } from '@quaerentor/contracts'
import { DEFAULT_RUNNER_GROUP, type JobQueue, type QueueDefinition } from '@quaerentor/kernel'
import { deadLetterEntryOf } from '../../admin-dashboard/index.js'
import type { RunnerStore } from './runner-store.js'

/** The token of `FailedJobs` among the providers. */
export const FAILED_JOBS = Symbol('FailedJobs')

/**
 * The page of the queues (task 13.12): every queue of the service with its figures and its newest failed jobs, beyond the few the dashboard
 * shows, and the retry or the drop of all the failed jobs of one queue. A job alone is tried again or dropped by the dashboard's routes.
 */
export class FailedJobs {
  constructor(
    private readonly store: RunnerStore,
    private readonly queue: JobQueue
  ) {}

  async read(): Promise<AdminQueues> {
    // A queue's server that does not answer would keep every request to it waiting: it is not asked for anything more
    if (!(await this.queue.isReachable())) return { reachable: false, queues: [] }
    const queues = await Promise.all(
      (await this.queuesOfService()).map(async (definition) => {
        const [{ waiting, active, delayed, failed, consumers }, jobs] = await Promise.all([
          this.queue.counts(definition),
          this.queue.deadLetters(definition, FAILED_JOBS_LISTED)
        ])
        return {
          name: definition.name,
          waiting,
          active,
          delayed,
          failed,
          runners: consumers,
          jobs: jobs.map((job) => deadLetterEntryOf(definition.name, job))
        }
      })
    )
    return { reachable: true, queues }
  }

  /** Puts the newest failed jobs of a queue back, at most one press's worth; how many, or nothing when there is no such queue. */
  retryAll(name: string): Promise<number | null> {
    return this.each(name, (definition, id) => this.queue.retryDeadLetter(definition, id))
  }

  /** Takes the newest failed jobs of a queue out, at most one press's worth; how many, or nothing when there is no such queue. */
  dropAll(name: string): Promise<number | null> {
    return this.each(name, (definition, id) => this.queue.dropDeadLetter(definition, id))
  }

  private async each(
    name: string,
    act: (queue: QueueDefinition<unknown>, id: string) => Promise<boolean>
  ): Promise<number | null> {
    const definition = (await this.queuesOfService()).find((queue) => queue.name === name)
    if (definition === undefined) return null
    let done = 0
    for (const { id } of await this.queue.deadLetters(definition, FAILED_JOBS_PER_PRESS)) {
      if (await act(definition, id)) done += 1
    }
    return done
  }

  /** A queue of the service by its name, so that a request names no queue of its own. */
  private async queuesOfService(): Promise<QueueDefinition<unknown>[]> {
    const groups = (await this.store.groups()).map(({ group }) => group)
    return queuesOfService([...new Set([DEFAULT_RUNNER_GROUP, ...groups])])
  }
}
