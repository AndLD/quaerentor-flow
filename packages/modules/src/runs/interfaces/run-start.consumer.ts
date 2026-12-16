import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { runsQueue } from '@quaerentor/contracts'
import { type JobQueue, STAGE, type StageConcurrency } from '@quaerentor/kernel'
import { JOB_QUEUE, RUNNER_GROUP, STAGE_CONCURRENCY } from '../../nest/index.js'
import { RUNS, type Runs } from '../application/runs.js'

/** The runner's consumer of its group's `runs` queue: a schedule's tick starts a run (record 0004). */
@Injectable()
export class RunStartConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(RUNS) private readonly runs: Runs,
    @Inject(RUNNER_GROUP) private readonly group: string,
    @Inject(STAGE_CONCURRENCY) private readonly concurrency: StageConcurrency
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.queue.consume(runsQueue(this.group), ({ payload }) => this.runs.startScheduled(payload.botId), {
      concurrency: this.concurrency[STAGE.Runs]
    })
  }
}
