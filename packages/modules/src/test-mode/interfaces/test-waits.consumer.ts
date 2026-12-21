import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { testWaitQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { TELL_WAITING, type TellWaiting } from '../application/tell-waiting.js'

/** The runner's look at who waits for a test, on its schedule. */
@Injectable()
export class TestWaitsConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(TELL_WAITING) private readonly waiting: TellWaiting
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.waiting.schedule()
    await this.queue.consume(testWaitQueue, () => this.waiting.look())
  }
}
