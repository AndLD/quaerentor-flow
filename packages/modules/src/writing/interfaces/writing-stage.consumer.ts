import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { stageQueue } from '@quaerentor/contracts'
import { type JobQueue, STAGE, type StageConcurrency } from '@quaerentor/kernel'
import { JOB_QUEUE, RUNNER_GROUP, STAGE_CONCURRENCY } from '../../nest/index.js'
import { STAGE_RETRY } from '../../runs/index.js'
import { WRITING_STAGE, type WritingStage } from '../application/writing-stage.js'

/** The runner's consumer of its group's `writing` queue (record 0004). */
@Injectable()
export class WritingStageConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(WRITING_STAGE) private readonly stage: WritingStage,
    @Inject(RUNNER_GROUP) private readonly group: string,
    @Inject(STAGE_CONCURRENCY) private readonly concurrency: StageConcurrency
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.queue.consume(
      stageQueue(STAGE.Writing, this.group),
      ({ payload, attempt }) => this.stage.handle(payload.runId, attempt >= STAGE_RETRY[STAGE.Writing].attempts),
      { concurrency: this.concurrency[STAGE.Writing] }
    )
  }
}
