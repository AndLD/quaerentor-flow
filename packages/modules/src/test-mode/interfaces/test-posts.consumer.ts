import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { testPostQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE, RUNNER_GROUP } from '../../nest/index.js'
import { SEND_TEST_POST, type SendTestPost } from '../application/send-test-post.js'

/** The runner's consumer of its group's test posts, one at a time, so that the service's bot sends far fewer than Telegram allows. */
@Injectable()
export class TestPostsConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(SEND_TEST_POST) private readonly sender: SendTestPost,
    @Inject(RUNNER_GROUP) private readonly group: string
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.queue.consume(testPostQueue(this.group), ({ payload }) => this.sender.handle(payload.runId))
  }
}
