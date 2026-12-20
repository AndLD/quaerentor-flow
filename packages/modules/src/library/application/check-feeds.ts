import { FEED_STATE, LIBRARY_VISIBILITY } from '@quaerentor/contracts'
import { type Clock, type Logger, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import { afterCheck } from '../domain/library-entry.js'
import type { FeedProbe } from './feed-probe.js'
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
      await this.repository.saveCheck(feed.id, check, this.clock.now())
      if (check.feedState === FEED_STATE.Dead && feed.feedState !== FEED_STATE.Dead) {
        this.log.warn(
          { entryId: feed.id, address: feed.address, botsUsing: feed.botsUsing },
          'a feed of the library stopped answering'
        )
        await this.tellStopped(feed)
      }
      if (check.feedState === FEED_STATE.Answering && feed.feedState === FEED_STATE.Dead) await this.tellBack(feed)
    }
  }

  private async tellStopped({ id, name, visibility }: LibraryEntry): Promise<void> {
    for (const { userId, botId } of await this.repository.readersOf(id)) {
      await this.notifier.tellOngoing(userId, stoppedFeed(botId, id), {
        kind: NOTIFICATION_KIND.SourceStopped,
        params: { botId, source: name }
      })
    }
    // A feed that one user keeps to themselves is theirs to mend
    if (visibility === LIBRARY_VISIBILITY.Private) return
    await this.notifier.raise(failingFeed(id), { kind: NOTIFICATION_KIND.SourceFailing, params: { source: name } })
  }

  private async tellBack({ id, name }: LibraryEntry): Promise<void> {
    for (const { userId, botId } of await this.repository.readersOf(id)) {
      await this.notifier.settle(userId, stoppedFeed(botId, id))
    }
    await this.notifier.end(failingFeed(id), { kind: NOTIFICATION_KIND.SourceFailing, params: { source: name } })
  }
}

const stoppedFeed = (botId: string, entryId: string): string => `source:${botId}:feed:${entryId}`

const failingFeed = (entryId: string): string => `source-failing:${entryId}`
