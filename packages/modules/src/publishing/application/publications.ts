import { MAINTENANCE_TASK, maintenanceQueue, PUBLISHING_ACTION, stageQueue } from '@quaerentor/contracts'
import { type Clock, type JobQueue, STAGE } from '@quaerentor/kernel'
import { actorOf } from '../../bot-access/index.js'
import type { BotOwner } from '../../bots/index.js'
import { type Runs, STAGE_RETRY } from '../../runs/index.js'

/** The token of `Publications` among the providers. */
export const PUBLICATIONS = Symbol('Publications')

/** The pass of the retention: once an hour (0.1.0's retention job). */
const RETENTION_SCHEDULE = { cron: '0 * * * *', timeZone: 'UTC' }

/** The pass that ends the waiting of the posts whose 24 hours are up (task 24.1): every 10 minutes, so that the page says so soon after. */
const REVIEW_EXPIRY_SCHEDULE = { cron: '*/10 * * * *', timeZone: 'UTC' }

/** The pruning of the sign-up's leavings (I-153): once an hour, past the half of it. */
const SIGN_UP_PRUNING_SCHEDULE = { cron: '17 * * * *', timeZone: 'UTC' }

/** The look at a scheduled maintenance, which tells the users that it started (task 14.6): every minute. */
const MAINTENANCE_WINDOW_SCHEDULE = { cron: '* * * * *', timeZone: 'UTC' }

/**
 * The API's side of the posts: a user's resend and take-down of a run's posts become jobs of the runner, which alone opens the bot's token
 * (record 0008), and the pass of the retention is scheduled.
 */
export class Publications {
  constructor(
    private readonly runs: Runs,
    private readonly queue: JobQueue,
    private readonly clock: Clock
  ) {}

  /**
   * Sends again what a run's posts did not deliver; false when the run is not of the user's bot. The runner tells `askedBy` what came of it
   * (the owner, unless an admin asks as the owner).
   */
  resend(owner: BotOwner, botId: string, runId: string, askedBy: string = actorOf(owner)): Promise<boolean> {
    return this.queueAction(owner, botId, runId, PUBLISHING_ACTION.Resend, askedBy)
  }

  /** Takes a run's posts down from their channels; false when the run is not of the user's bot. The runner tells `askedBy` what came of it. */
  takeDown(owner: BotOwner, botId: string, runId: string, askedBy: string = actorOf(owner)): Promise<boolean> {
    return this.queueAction(owner, botId, runId, PUBLISHING_ACTION.TakeDown, askedBy)
  }

  /** The repeated job of the retention, which the API keeps in the queue at its start (record 0004: a lost Redis is a restart). */
  async scheduleMaintenance(): Promise<void> {
    await this.queue.schedule(maintenanceQueue, MAINTENANCE_TASK.Retention, RETENTION_SCHEDULE, {
      task: MAINTENANCE_TASK.Retention
    })
    await this.queue.schedule(maintenanceQueue, MAINTENANCE_TASK.ExpireReviews, REVIEW_EXPIRY_SCHEDULE, {
      task: MAINTENANCE_TASK.ExpireReviews
    })
    await this.queue.schedule(maintenanceQueue, MAINTENANCE_TASK.PruneSignUps, SIGN_UP_PRUNING_SCHEDULE, {
      task: MAINTENANCE_TASK.PruneSignUps
    })
    await this.queue.schedule(maintenanceQueue, MAINTENANCE_TASK.MaintenanceWindow, MAINTENANCE_WINDOW_SCHEDULE, {
      task: MAINTENANCE_TASK.MaintenanceWindow
    })
  }

  private async queueAction(
    owner: BotOwner,
    botId: string,
    runId: string,
    action: typeof PUBLISHING_ACTION.Resend | typeof PUBLISHING_ACTION.TakeDown,
    askedBy: string
  ): Promise<boolean> {
    const run = await this.runs.ofBot(owner, botId, runId)
    if (run === null) return false
    await this.queue.send(
      stageQueue(STAGE.Publishing, run.runnerGroup),
      { runId, action, askedBy },
      { id: `${runId}-${action}-${String(this.clock.now().getTime())}`, retry: STAGE_RETRY[STAGE.Publishing] }
    )
    return true
  }
}
