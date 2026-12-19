import { FEED_STATE } from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import { afterCheck } from '../domain/library-entry.js'
import type { FeedProbe } from './feed-probe.js'
import type { LibraryRepository } from './library-repository.js'

/**
 * The periodic check of the library's feeds (product: the library of sources): each feed asked once, and marked dead after the checks it
 * missed in a row; a dead feed is suggested no more. The users of the bots that use it are told by the notifications (15.1), logged until then.
 */
export class CheckFeeds {
  constructor(
    private readonly repository: LibraryRepository,
    private readonly probe: FeedProbe,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  async check(): Promise<void> {
    for (const feed of await this.repository.feeds()) {
      const check = afterCheck(feed, await this.probe.answers(feed.address))
      await this.repository.saveCheck(feed.id, check, this.clock.now())
      if (check.feedState === FEED_STATE.Dead && feed.feedState !== FEED_STATE.Dead) {
        this.log.warn(
          { entryId: feed.id, address: feed.address, botsUsing: feed.botsUsing },
          'a feed of the library stopped answering'
        )
      }
    }
  }
}
