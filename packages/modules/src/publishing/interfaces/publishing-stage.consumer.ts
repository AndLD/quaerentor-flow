import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { MAINTENANCE_TASK, maintenanceQueue, PUBLISHING_ACTION, stageQueue } from '@quaerentor/contracts'
import { AT_STOP, type JobQueue, STAGE, type StageConcurrency } from '@quaerentor/kernel'
import { JOB_QUEUE, RUNNER_GROUP, STAGE_CONCURRENCY } from '../../nest/index.js'
import { INVITATION_UPKEEP, type InvitationLeavings } from '../../bot-invitations/index.js'
import { SIGN_UP_PRUNING, type SignUpLeavings } from '../../accounts/index.js'
import { READER_ADMIN, type ReaderUpkeep } from '../../readers/index.js'
import { MAINTENANCE_MODE, type MaintenanceMode } from '../../site/index.js'
import { NOTIFICATIONS, type Notifications } from '../../notifications/index.js'
import { STAGE_RETRY } from '../../runs/index.js'
import { PUBLISHING_STAGE, type PublishingStage } from '../application/publishing-stage.js'

/** The runner's consumers of its group's `publishing` queue and of the `maintenance` queue (record 0004). */
@Injectable()
export class PublishingStageConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(PUBLISHING_STAGE) private readonly stage: PublishingStage,
    @Inject(RUNNER_GROUP) private readonly group: string,
    @Inject(STAGE_CONCURRENCY) private readonly concurrency: StageConcurrency,
    @Inject(NOTIFICATIONS) private readonly notifications: Notifications,
    @Inject(SIGN_UP_PRUNING) private readonly signUps: SignUpLeavings,
    @Inject(INVITATION_UPKEEP) private readonly invitations: InvitationLeavings,
    @Inject(READER_ADMIN) private readonly readers: ReaderUpkeep,
    @Inject(MAINTENANCE_MODE) private readonly maintenance: MaintenanceMode
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(
      stageQueue(STAGE.Publishing, this.group),
      ({ id, payload, attempt }) =>
        this.stage.handle(
          payload.runId,
          payload.action ?? PUBLISHING_ACTION.Publish,
          attempt >= STAGE_RETRY[STAGE.Publishing].attempts,
          {
            jobId: id,
            ...(payload.later !== undefined && { later: payload.later }),
            ...(payload.askedBy !== undefined && { askedBy: payload.askedBy })
          }
        ),
      // At a stop the job ends between two messages and goes back to the queue; one still in the middle of a message (Telegram's answer awaited)
      // stays held, since a runner that took it up at once could send that message again. The queue takes it as stalled after its lock ends
      { concurrency: this.concurrency[STAGE.Publishing], atStop: AT_STOP.Hold }
    )
    // The hourly maintenance: the old notifications first, so that a channel that does not answer does not keep them
    await this.queue.consume(maintenanceQueue, async ({ payload }) => {
      // The posts whose time for review is up are ended on their own, and those with no expiry are reminded of, every few minutes
      if (payload.task === MAINTENANCE_TASK.ExpireReviews) {
        await this.stage.settleReviews()
        return
      }
      // A scheduled maintenance whose time has come: the users are told that it started (14.6)
      if (payload.task === MAINTENANCE_TASK.MaintenanceWindow) {
        await this.maintenance.settle()
        return
      }
      // What the sign-up leaves that no one takes: old acceptances and the counts of its limit (I-153)
      if (payload.task === MAINTENANCE_TASK.PruneSignUps) {
        await this.signUps.run()
        // The invitations to a bot: the clocks of those whose person waits for a let-in, and the ones that ended (task 22.3)
        await this.invitations.run()
        // The records of the readers who stopped or were removed, once an admin turned the clean-up on (task 27.3)
        await this.readers.prune()
        return
      }
      await this.notifications.deleteOld()
      await this.stage.recoverBrokenRuns()
      await this.stage.deleteExpired()
    })
  }
}
