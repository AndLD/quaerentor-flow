import {
  type AdminDashboard,
  DASHBOARD_SERVICE,
  type DeadLetterEntry,
  type QueueHealth,
  queuesOfService,
  runsQueue,
  type ServiceHealth,
  type ResourceUsage,
  type TopicRefusals,
  USAGE_RESOURCE
} from '@quaerentor/contracts'
import { type Clock, DEFAULT_RUNNER_GROUP, type JobQueue, type QueueDefinition } from '@quaerentor/kernel'
import { dayStartOf, SERVICE_TIME_ZONE } from '../../bots/index.js'
import type { DashboardStore } from './dashboard-store.js'
import type { Machine } from './machine.js'

export const DASHBOARD = Symbol('Dashboard')

/** The newest failed runs and the newest dead letters of each queue that the dashboard shows. */
export const DASHBOARD_LIST_SIZE = 20

/** How much of a job's reason of failure the dashboard shows. */
const REASON_LENGTH = 500

/** The storage of the database's free plan (record 0003): 1 GB. */
export const DATABASE_STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024

/** The ids a job names what it was about by; the payload of a job that failed may be anything. */
function namedBy(payload: unknown, key: 'botId' | 'runId'): string | null {
  const value: unknown = typeof payload === 'object' && payload !== null ? Reflect.get(payload, key) : undefined
  return typeof value === 'string' ? value : null
}

interface QueueState {
  readonly health: QueueHealth[]
  readonly deadLetters: DeadLetterEntry[]
  readonly runners: ServiceHealth[]
  readonly memory: ResourceUsage[]
}

/**
 * The dashboard of the admins (task 13.7): the health of the services, today's runs and their failures, the queues with their dead letters,
 * which an admin may try again or drop, and the use of the database, the queue's server, and the server's memory and disk.
 */
export class Dashboard {
  constructor(
    private readonly store: DashboardStore,
    private readonly queue: JobQueue,
    private readonly machine: Machine,
    private readonly clock: Clock,
    private readonly topics: { refusals(): Promise<TopicRefusals> }
  ) {}

  async read(): Promise<AdminDashboard> {
    const since = dayStartOf(this.clock.now(), SERVICE_TIME_ZONE, 0)
    const [runs, groups, size, memory, disk, reachable, topicRefusals] = await Promise.all([
      this.store.runsSince(since, DASHBOARD_LIST_SIZE),
      this.groups(),
      this.store.databaseBytes(),
      this.machine.memory(),
      this.machine.disk(),
      this.queue.isReachable(),
      this.topics.refusals()
    ])
    // A queue's server that does not answer would keep every request to it waiting: it is not asked for anything more
    const queues = reachable ? await this.queuesOfGroups(groups) : down(groups)
    return {
      services: [
        { service: DASHBOARD_SERVICE.Api, group: null, up: true },
        // The reads above answered
        { service: DASHBOARD_SERVICE.Database, group: null, up: true },
        { service: DASHBOARD_SERVICE.Queue, group: null, up: reachable },
        ...queues.runners
      ],
      runs: {
        total: runs.total,
        failed: runs.failed,
        failures: runs.failures.map((run) => ({ ...run, at: run.at.toISOString() }))
      },
      queues: queues.health,
      deadLetters: queues.deadLetters,
      usage: [
        { resource: USAGE_RESOURCE.DatabaseStorage, used: size, limit: DATABASE_STORAGE_LIMIT_BYTES },
        ...queues.memory,
        { resource: USAGE_RESOURCE.Memory, ...memory },
        { resource: USAGE_RESOURCE.Disk, ...disk }
      ],
      topicRefusals
    }
  }

  /** Puts a dead letter back in its queue; false when there is no such queue or job. */
  async retry(queue: string, id: string): Promise<boolean> {
    const definition = await this.queueNamed(queue)
    return definition !== undefined && (await this.queue.retryDeadLetter(definition, id))
  }

  async drop(queue: string, id: string): Promise<boolean> {
    const definition = await this.queueNamed(queue)
    return definition !== undefined && (await this.queue.dropDeadLetter(definition, id))
  }

  private async groups(): Promise<string[]> {
    return [...new Set([DEFAULT_RUNNER_GROUP, ...(await this.store.runnerGroups())])].sort((a, b) => a.localeCompare(b))
  }

  /** A queue of the service by its name, so that a request names no queue of its own. */
  private async queueNamed(name: string): Promise<QueueDefinition<unknown> | undefined> {
    return queuesOfService(await this.groups()).find((queue) => queue.name === name)
  }

  private async queuesOfGroups(groups: readonly string[]): Promise<QueueState> {
    const read = await Promise.all(
      queuesOfService(groups).map(async (queue) => ({
        name: queue.name,
        counts: await this.queue.counts(queue),
        dead: await this.queue.deadLetters(queue, DASHBOARD_LIST_SIZE)
      }))
    )
    // A group has a runner when one takes the starts of its runs
    const runners = await Promise.all(
      groups.map(async (group) => ({
        service: DASHBOARD_SERVICE.Runner,
        group,
        up: (await this.queue.counts(runsQueue(group))).consumers > 0
      }))
    )
    const { used, limit } = await this.queue.memory()
    return {
      health: read.map(({ name, counts: { waiting, active, delayed, failed } }) => ({
        name,
        waiting,
        active,
        delayed,
        failed
      })),
      deadLetters: read.flatMap(({ name, dead }) =>
        dead.map(({ id, payload, reason, failedAt }) => ({
          queue: name,
          id,
          botId: namedBy(payload, 'botId'),
          runId: namedBy(payload, 'runId'),
          reason: reason.slice(0, REASON_LENGTH),
          failedAt: failedAt?.toISOString() ?? null
        }))
      ),
      runners,
      memory: [{ resource: USAGE_RESOURCE.QueueMemory, used, limit }]
    }
  }
}

/** The queues while their server does not answer: nothing to show of them, and no runner can be told to work. */
const down = (groups: readonly string[]): QueueState => ({
  health: [],
  deadLetters: [],
  runners: groups.map((group) => ({ service: DASHBOARD_SERVICE.Runner, group, up: false })),
  memory: []
})
