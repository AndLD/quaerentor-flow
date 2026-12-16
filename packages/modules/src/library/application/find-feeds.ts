import { LIBRARY_KIND, LIBRARY_VISIBILITY } from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import { isFeedSearchDue, weekBefore } from '../domain/outlet.js'
import type { FeedFinder } from './feed-finder.js'
import type { LibraryRepository } from './library-repository.js'
import type { OutletRepository } from './outlet-repository.js'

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
    private readonly log: Logger
  ) {}

  async searchDue(): Promise<void> {
    const due = (await this.outlets.wantingFeeds()).filter(({ feed }) => isFeedSearchDue(feed, this.clock.now()))
    const found: string[] = []
    for (const { entryId, domain, addedBy, feed, language } of due) {
      const at = this.clock.now()
      if (!(await this.outlets.claimSearch(entryId, weekBefore(at), at))) continue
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
        found.push(domain)
      } else if (feed.failedChecks === null) {
        // A search that finds nothing leaves an outlet the feed that does not answer, which may answer again
        await this.outlets.setFeed(entryId, search, at)
      }
    }
    if (due.length > 0) this.log.info({ searched: due.length, found }, 'the feeds of the outlets were searched')
  }
}
