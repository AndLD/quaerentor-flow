import { FEED_STATE, LIBRARY_VISIBILITY } from '@quaerentor/contracts'
import { type Clock, type Logger, type Notice, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import { afterCheck } from '../domain/library-entry.js'
import type { FeedProbe } from './feed-probe.js'
import { shownNameOf } from './public-sources.js'
import type { LibraryEntry } from '../domain/library-entry.js'
import type { LibraryRepository } from './library-repository.js'

/**
 * The periodic check of the library's feeds (product: the library of sources): each feed asked once, and marked dead after the checks it
 * missed in a row; a dead feed is suggested no more. The users of the bots that read it are told once that the source stopped working, and
 * the admins of a source that is failing when the entry is not a user's own.
 */
export class CheckFeeds {
  constructor(
    private readonly repository: LibraryRepository,
    private readonly probe: FeedProbe,
    private readonly clock: Clock,
    private readonly log: Logger,
    private readonly notifier: Notifier
  ) {}

  async check(): Promise<void> {
    for (const feed of await this.repository.feeds()) {
      const check = afterCheck(feed, await this.probe.answers(feed.address))
      const died = check.feedState === FEED_STATE.Dead && feed.feedState !== FEED_STATE.Dead
      // Told before the state is saved: a telling that fails leaves the change to the next check
      if (died) await this.tellStopped(feed)
      if (check.feedState === FEED_STATE.Answering && feed.feedState === FEED_STATE.Dead) {
        await this.notifier.end(failingFeed(feed.id), failingNotice(feed))
      }
      await this.repository.saveCheck(feed.id, check, this.clock.now())
      if (died) {
        this.log.warn(
          { entryId: feed.id, address: feed.address, botsUsing: feed.botsUsing },
          'a feed of the library stopped answering'
        )
      }
    }
  }

  // Once a death of the feed: its state changes once until it answers again, so nothing goes on to be ended. A check run again the same
  // day adds nothing
  private async tellStopped(feed: LibraryEntry): Promise<void> {
    const { id, visibility } = feed
    const day = this.clock.now().toISOString().slice(0, 10)
    for (const { userId, botId } of await this.repository.readersOf(id)) {
      await this.notifier.tell(userId, {
        kind: NOTIFICATION_KIND.SourceStopped,
        // Another user is told the site of the address while an admin has not approved the name its user typed (I-206)
        params: { botId, source: shownNameOf(feed, userId) },
        key: `${NOTIFICATION_KIND.SourceStopped}:${botId}:${id}:${day}`
      })
    }
    // A feed that one user keeps to themselves is theirs to mend
    if (visibility !== LIBRARY_VISIBILITY.Private) await this.notifier.raise(failingFeed(id), failingNotice(feed))
  }
}

const failingFeed = (entryId: string): string => `source-failing:${entryId}`

const failingNotice = ({ name }: LibraryEntry): Notice => ({
  kind: NOTIFICATION_KIND.SourceFailing,
  params: { source: name }
})
