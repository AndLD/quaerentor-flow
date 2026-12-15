import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { stageQueue } from '@quaerentor/contracts'
import { type JobQueue, STAGE } from '@quaerentor/kernel'
import { JOB_QUEUE, RUNNER_GROUP } from '../../nest/index.js'
import { STAGE_RETRY } from '../../runs/index.js'
import { SEARCH_STAGE, type SearchStage } from '../application/search-stage.js'

/** The runner's consumer of its group's `search` queue (record 0004). */
@Injectable()
export class SearchStageConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(SEARCH_STAGE) private readonly stage: SearchStage,
    @Inject(RUNNER_GROUP) private readonly group: string
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.queue.consume(stageQueue(STAGE.Search, this.group), ({ payload, attempt }) =>
      this.stage.handle(payload.runId, attempt >= STAGE_RETRY[STAGE.Search].attempts)
    )
  }
}
