import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { BILLING_TASK, billingQueue } from '@quaerentor/contracts'
import { describeError, type JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { PLAN_CHOICES, type PlanChoices } from '../application/plan-choices.js'
import { PLAN_GRANTS, type PlanGrants } from '../application/plan-grants.js'
import { TRIALS, type Trials } from '../application/trials.js'
import {
  SUBSCRIPTION_COMPARISON,
  type SubscriptionComparison,
  TEST_SUBSCRIPTION_COMPARISON
} from '../application/subscription-comparison.js'
import {
  type BillingWarnings,
  SUBSCRIPTIONS,
  type Subscriptions,
  TEST_SUBSCRIPTIONS
} from '../application/subscriptions.js'
import { TEST_PAYMENTS, type TestPayments } from '../application/test-payments.js'

/** How often the job of the billing runs: every five minutes, so that a smaller plan is asked of the gateway well within its lead. */
const SETTLE_SCHEDULE = { cron: '*/5 * * * *', timeZone: 'UTC' }

/**
 * When the comparison with the gateway runs: once a day, at a quiet hour of the night (UTC), which is away from the hours the library looks at its
 * feeds (four) and the hours the service's own jobs run on the hour; the bots' runs are their users' own times, and a pass only reads.
 */
const COMPARE_SCHEDULE = { cron: '47 2 * * *', timeZone: 'UTC' }

/** The token of what the job writes a failure it only notes to. */
export const BILLING_JOB_WARNINGS = Symbol('BillingJobWarnings')

/** The token of `BillingJobs` among the providers. */
export const BILLING_JOBS = Symbol('BillingJobs')

/** The API's consumer of the job of the billing: only the API holds the gateway's key. */
@Injectable()
export class BillingJobs implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: Subscriptions,
    @Inject(TEST_SUBSCRIPTIONS) private readonly testSubscriptions: Subscriptions,
    @Inject(PLAN_GRANTS) private readonly grants: PlanGrants,
    @Inject(TRIALS) private readonly trials: Trials,
    @Inject(PLAN_CHOICES) private readonly choices: PlanChoices,
    @Inject(SUBSCRIPTION_COMPARISON) private readonly comparison: SubscriptionComparison,
    @Inject(TEST_SUBSCRIPTION_COMPARISON) private readonly testComparison: SubscriptionComparison,
    @Inject(TEST_PAYMENTS) private readonly testPayments: Pick<TestPayments, 'endWithoutPermission'>,
    @Inject(BILLING_JOB_WARNINGS) private readonly warnings: BillingWarnings
  ) {}

  /** Keeps the job in the queue, which the API does at its start (record 0004). */
  async schedule(): Promise<void> {
    await this.queue.schedule(billingQueue, BILLING_TASK.Settle, SETTLE_SCHEDULE, { task: BILLING_TASK.Settle })
    await this.queue.schedule(billingQueue, BILLING_TASK.Compare, COMPARE_SCHEDULE, { task: BILLING_TASK.Compare })
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(billingQueue, async ({ payload }) => {
      if (payload.task === BILLING_TASK.Compare) await this.compare()
      else await this.run()
    })
  }

  /**
   * The daily comparison of each store with its own subscriptions (17.12, 17.15): the live one first, whose failure the queue tries again; the test
   * one after, whose failure is only written, so that a retry never compares the live store twice.
   */
  private async compare(): Promise<void> {
    await this.testComparison.compareAll().catch((error: unknown) => {
      this.warnings.warn(`The test store was not compared: ${describeError(error)}`)
    })
    await this.comparison.compareAll()
  }

  /**
   * One run of the job: the subscriptions are settled, and the plans given whose end came are ended (17.6), and so are the trials whose time has come (17.4), so that a gift or a trial ends by itself when nobody
   * looks. The two are independent: one that fails does not hold the other back, and the run fails afterwards so that the queue tries it again.
   */
  async run(): Promise<void> {
    const failures: unknown[] = []
    for (const work of [
      () => this.grants.endOverdue(),
      () => this.trials.settle(),
      () => this.subscriptions.settle(),
      // The tests of the admins who may test no more are ended, so that the test store renews nothing for them (17.15)
      () => this.testPayments.endWithoutPermission(),
      // The test store's events and waiting plans are settled apart, so that one store failing never holds the other back (17.15)
      () => this.testSubscriptions.settle(),
      // Last: what the three before lowered is applied, and what the plan allows again is given back (17.9)
      () => this.choices.settle()
    ]) {
      await work().catch((error: unknown) => failures.push(error))
    }
    if (failures.length > 0) throw failures[0]
  }
}
