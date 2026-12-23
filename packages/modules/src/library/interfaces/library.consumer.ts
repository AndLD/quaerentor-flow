import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { LIBRARY_TASK, type LibraryJob, libraryQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { CHECK_FEEDS, FIND_FEEDS, FIND_OUTLETS, PROPOSE_TAGS } from '../application/tokens.js'
import type { CheckFeeds } from '../application/check-feeds.js'
import type { FindFeeds } from '../application/find-feeds.js'
import type { FindOutlets } from '../application/find-outlets.js'
import type { ProposeTags } from '../application/propose-tags.js'

/** The runner's consumer of the library's queue: the check and the search of the feeds, the tags of a new entry, the outlets of a run. */
@Injectable()
export class LibraryConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(CHECK_FEEDS) private readonly checks: CheckFeeds,
    @Inject(PROPOSE_TAGS) private readonly tags: ProposeTags,
    @Inject(FIND_OUTLETS) private readonly outlets: FindOutlets,
    @Inject(FIND_FEEDS) private readonly feeds: FindFeeds
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(libraryQueue, ({ payload }) => this.handle(payload))
  }

  private handle(job: LibraryJob): Promise<void> {
    switch (job.task) {
      case LIBRARY_TASK.CheckFeeds:
        return this.checks.check()
      case LIBRARY_TASK.ProposeTags:
        return this.tags.propose(job.entryId, job.userId)
      case LIBRARY_TASK.FindOutlets:
        return this.outlets.update(job.runId)
      case LIBRARY_TASK.FindFeeds:
        return job.entryId === undefined ? this.feeds.searchDue() : this.feeds.searchOne(job.entryId)
    }
  }
}
