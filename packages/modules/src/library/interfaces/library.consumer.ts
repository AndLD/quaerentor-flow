import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { LIBRARY_TASK, libraryQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { CHECK_FEEDS, PROPOSE_TAGS } from '../application/tokens.js'
import type { CheckFeeds } from '../application/check-feeds.js'
import type { ProposeTags } from '../application/propose-tags.js'

/** The runner's consumer of the library's queue: the check of the feeds and the tags of a new entry. */
@Injectable()
export class LibraryConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(CHECK_FEEDS) private readonly checks: CheckFeeds,
    @Inject(PROPOSE_TAGS) private readonly tags: ProposeTags
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(libraryQueue, async ({ payload }) => {
      if (payload.task === LIBRARY_TASK.CheckFeeds) await this.checks.check()
      else await this.tags.propose(payload.entryId, payload.userId)
    })
  }
}
