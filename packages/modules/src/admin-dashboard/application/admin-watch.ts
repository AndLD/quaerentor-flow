import { ADMIN_WATCH_TASK, adminWatchQueue, USAGE_RESOURCE } from '@quaerentor/contracts'
import { type Clock, type JobQueue, type Notice, type Notifier, NOTIFICATION_KIND } from '@quaerentor/kernel'
import type { DashboardStore } from './dashboard-store.js'
import type { Dashboard } from './dashboard.js'

export const ADMIN_WATCH = Symbol('AdminWatch')

/** Emails bounce or draw complaints at a rate that threatens the sender's standing: SES warns at 5% bounces and 0.1% complaints. */
export const BOUNCE_RATE = 0.05
export const COMPLAINT_RATE = 0.001

/** Too few emails to say anything of a rate. */
export const FEW_EMAILS = 20

const DAY_MS = 86_400_000

/** A free tier is near its limit from this share of it on. */
export const NEAR_LIMIT = 0.8

/** The failed jobs of the queues are piling up from this many on. */
export const PILING_UP = 10

const LOOK_SCHEDULE = { cron: '15 * * * *', timeZone: 'UTC' }

/** The free tiers the dashboard reads, by the words the admins are told; the server's memory and disk are its own watch's. */
const FREE_TIERS: Readonly<Partial<Record<string, string>>> = {
  [USAGE_RESOURCE.DatabaseStorage]: 'database storage',
  [USAGE_RESOURCE.QueueMemory]: "queue's memory"
}

/**
 * The service's own look at itself, hourly (task 15.7): the cap of users reached, a free tier near its limit, failed jobs piling up and
 * a runner group with no runner are told to the admins once until they end. What the server's watch tells already is not looked at here.
 */
export class AdminWatch {
  constructor(
    private readonly dashboard: Pick<Dashboard, 'read'>,
    private readonly notifier: Notifier,
    private readonly queue: JobQueue,
    private readonly signUp: Pick<DashboardStore, 'userCapReached' | 'emailRates'>,
    private readonly clock: Clock
  ) {}

  /** Keeps the look in the queue, which the API does at its start (record 0004). */
  async schedule(): Promise<void> {
    await this.queue.schedule(adminWatchQueue, ADMIN_WATCH_TASK.Look, LOOK_SCHEDULE, { task: ADMIN_WATCH_TASK.Look })
  }

  async look(): Promise<void> {
    await this.tell('user-cap', await this.signUp.userCapReached(), { kind: NOTIFICATION_KIND.UserCapReached })
    const { sent, bounced, complained } = await this.signUp.emailRates(new Date(this.clock.now().getTime() - DAY_MS))
    const bouncing = sent >= FEW_EMAILS && (bounced / sent >= BOUNCE_RATE || complained / sent >= COMPLAINT_RATE)
    await this.tell('email-bounces', bouncing, {
      kind: NOTIFICATION_KIND.EmailBouncesRising,
      params: { percent: Math.round(((bounced + complained) / Math.max(sent, 1)) * 100) }
    })
    const { usage, queues, services } = await this.dashboard.read()
    for (const { resource, used, limit } of usage) {
      const name = FREE_TIERS[resource]
      if (name === undefined || limit === null || limit === 0) continue
      const percent = Math.round((used / limit) * 100)
      await this.tell(`free-tier:${resource}`, used / limit >= NEAR_LIMIT, {
        kind: NOTIFICATION_KIND.FreeTierNearLimit,
        params: { resource: name, percent }
      })
    }
    // A queue's server that does not answer shows no queue: what was told of them stays as it is
    if (queues.length === 0) return
    const failed = queues.reduce((sum, queue) => sum + queue.failed, 0)
    await this.tell('jobs-piling-up', failed >= PILING_UP, {
      kind: NOTIFICATION_KIND.JobsPilingUp,
      params: { failed }
    })
    for (const { group, up } of services) {
      if (group === null) continue
      await this.tell(`runner-down:${group}`, !up, { kind: NOTIFICATION_KIND.RunnerDown, params: { group } })
    }
  }

  private tell(name: string, goingOn: boolean, notice: Notice): Promise<void> {
    return goingOn ? this.notifier.raise(name, notice) : this.notifier.end(name, notice)
  }
}
