import { LIBRARY_KIND, LIBRARY_VISIBILITY } from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import { DEAD_AFTER_FAILED_CHECKS } from '../domain/library-entry.js'
import { isFeedSearchDue, weekBefore } from '../domain/outlet.js'
import type { FeedFinder } from './feed-finder.js'
import type { LibraryRepository } from './library-repository.js'
import type { OutletRepository, OutletToSearch } from './outlet-repository.js'
import type { OutletSettingsStore } from './outlet-settings.js'

/**
 * The one place that searches feeds (0.1.0's task 8.8): for the outlets that bots want a feed of and that have none, or one that the daily
 * check found silent, once a week each. A feed that answers is never replaced, nor one chosen by hand or taken away by an admin. A feed found
 * joins the library as a public one, under the name of its outlet; its tags wait for the admins, so that no user's key pays for them.
 */
export class FindFeeds {
  constructor(
    private readonly outlets: OutletRepository,
    private readonly library: Pick<LibraryRepository, 'add'>,
    private readonly finder: FeedFinder,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly log: Logger,
    private readonly settings: Pick<OutletSettingsStore, 'botsTakeSources'>
  ) {}

  /** Nothing while the service's switch of the taking of new sources is off (28.8): no feed is searched by itself, and an admin's own ask (`searchOne`) goes on. */
  async searchDue(): Promise<void> {
    if (!(await this.settings.botsTakeSources())) return
    const due = (await this.outlets.wantingFeeds()).filter(({ feed }) => isFeedSearchDue(feed, this.clock.now()))
    const found: string[] = []
    for (const outlet of due) {
      const at = this.clock.now()
      if (!(await this.outlets.claimSearch(outlet.entryId, weekBefore(at), at))) continue
      if (await this.search(outlet, at)) found.push(outlet.domain)
    }
    if (due.length > 0) this.log.info({ searched: due.length, found }, 'the feeds of the outlets were searched')
  }

  /**
   * The search of one outlet that an admin asked for, out of its week: it takes an outlet with no feed, or whose feed does not answer, and a
   * feed that an admin took away or chose is replaced too, as the admin asks.
   */
  async searchOne(entryId: string): Promise<void> {
    const outlet = await this.outlets.toSearch(entryId)
    if (outlet === null) return
    const at = this.clock.now()
    if (outlet.feed.failedChecks !== null && outlet.feed.failedChecks < DEAD_AFTER_FAILED_CHECKS) return
    await this.outlets.claimSearch(entryId, at, at)
    const found = await this.search(outlet, at)
    this.log.info({ entryId, domain: outlet.domain, found }, "the feed of an outlet was searched at an admin's request")
  }

  /** Searches an outlet's feed and gives it the one found; whether one was found. */
  private async search({ entryId, domain, addedBy, feed, language }: OutletToSearch, at: Date): Promise<boolean> {
    const search = await this.finder.find(domain, language)
    if ('feedUrl' in search) {
      const { entry } = await this.library.add({
        id: this.newId(),
        kind: LIBRARY_KIND.Feed,
        address: search.feedUrl,
        name: domain,
        visibility: LIBRARY_VISIBILITY.Pending,
        addedBy,
        at
      })
      await this.outlets.setFeed(entryId, { feedId: entry.id }, at)
      return true
    }
    // A search that finds nothing leaves an outlet the feed that does not answer, which may answer again
    if (feed.failedChecks === null) await this.outlets.setFeed(entryId, search, at)
    return false
  }
}
