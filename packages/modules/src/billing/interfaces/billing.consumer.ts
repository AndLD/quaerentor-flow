import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { BILLING_TASK, billingQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { SUBSCRIPTIONS, type Subscriptions } from '../application/subscriptions.js'

/** How often the job of the billing runs: every five minutes, so that a smaller plan is asked of the gateway well within its lead. */
const SETTLE_SCHEDULE = { cron: '*/5 * * * *', timeZone: 'UTC' }

/** The token of `BillingJobs` among the providers. */
export const BILLING_JOBS = Symbol('BillingJobs')

/** The API's consumer of the job of the billing: only the API holds the gateway's key. */
@Injectable()
export class BillingJobs implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: Subscriptions
  ) {}

  /** Keeps the job in the queue, which the API does at its start (record 0004). */
  async schedule(): Promise<void> {
    await this.queue.schedule(billingQueue, BILLING_TASK.Settle, SETTLE_SCHEDULE, { task: BILLING_TASK.Settle })
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(billingQueue, () => this.subscriptions.settle())
  }
}
