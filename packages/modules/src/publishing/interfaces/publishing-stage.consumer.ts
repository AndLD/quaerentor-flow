import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { maintenanceQueue, PUBLISHING_ACTION, stageQueue } from '@quaerentor/contracts'
import { type JobQueue, STAGE, type StageConcurrency } from '@quaerentor/kernel'
import { JOB_QUEUE, RUNNER_GROUP, STAGE_CONCURRENCY } from '../../nest/index.js'
import { STAGE_RETRY } from '../../runs/index.js'
import { PUBLISHING_STAGE, type PublishingStage } from '../application/publishing-stage.js'

/** The runner's consumers of its group's `publishing` queue and of the `maintenance` queue (record 0004). */
@Injectable()
export class PublishingStageConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(PUBLISHING_STAGE) private readonly stage: PublishingStage,
    @Inject(RUNNER_GROUP) private readonly group: string,
    @Inject(STAGE_CONCURRENCY) private readonly concurrency: StageConcurrency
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
            ...(payload.clearedBy !== undefined && { clearedBy: payload.clearedBy })
          }
        ),
      { concurrency: this.concurrency[STAGE.Publishing] }
    )
    await this.queue.consume(maintenanceQueue, async () => {
      await this.stage.deleteExpired()
    })
  }
}
