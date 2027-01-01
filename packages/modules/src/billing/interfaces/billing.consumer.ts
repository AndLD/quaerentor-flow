import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { BILLING_TASK, billingQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { SUBSCRIPTION_COMPARISON, type SubscriptionComparison } from '../application/subscription-comparison.js'
import { SUBSCRIPTIONS, type Subscriptions } from '../application/subscriptions.js'

/** How often the job of the billing runs: every five minutes, so that a smaller plan is asked of the gateway well within its lead. */
const SETTLE_SCHEDULE = { cron: '*/5 * * * *', timeZone: 'UTC' }

/**
 * When the comparison with the gateway runs: once a day, at a quiet hour of the night (UTC), which is away from the hours the library looks at its
 * feeds (four) and the hours the service's own jobs run on the hour; the bots' runs are their users' own times, and a pass only reads.
 */
const COMPARE_SCHEDULE = { cron: '47 2 * * *', timeZone: 'UTC' }

/** The token of `BillingJobs` among the providers. */
export const BILLING_JOBS = Symbol('BillingJobs')

/** The API's consumer of the job of the billing: only the API holds the gateway's key. */
@Injectable()
export class BillingJobs implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: Subscriptions,
    @Inject(SUBSCRIPTION_COMPARISON) private readonly comparison: SubscriptionComparison
  ) {}

  /** Keeps the job in the queue, which the API does at its start (record 0004). */
  async schedule(): Promise<void> {
    await this.queue.schedule(billingQueue, BILLING_TASK.Settle, SETTLE_SCHEDULE, { task: BILLING_TASK.Settle })
    await this.queue.schedule(billingQueue, BILLING_TASK.Compare, COMPARE_SCHEDULE, { task: BILLING_TASK.Compare })
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(billingQueue, async ({ payload }) => {
      if (payload.task === BILLING_TASK.Compare) await this.comparison.compareAll()
      else await this.subscriptions.settle()
    })
  }
}
