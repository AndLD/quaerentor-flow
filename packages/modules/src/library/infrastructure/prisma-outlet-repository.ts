import { BOT_LANGUAGE, type BotLanguage } from '@quaerentor/contracts'
import {
  FEED_STATE,
  type FeedMissing,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type LibraryVisibility
} from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { BotOutlet, FoundOutlet, OutletRepository, OutletToSearch } from '../application/outlet-repository.js'

/** The columns of a bot's use of an outlet that a run writes. */
const columnsOf = ({
  runs,
  topics,
  feedLanguage
}: FoundOutlet): { keptRuns: number; topics: string[]; feedLanguage: BotLanguage | null } => ({
  keptRuns: runs,
  topics: [...topics],
  feedLanguage
})

/** The outlets of the library in the store: an entry of the kind outlet, its feed another entry, and the bots that use it. */
export class PrismaOutletRepository implements OutletRepository {
  constructor(private readonly database: Database) {}

  async ofBot(botId: string): Promise<BotOutlet[]> {
    const rows = await this.database.libraryUse.findMany({
      // A domain of the library is a site too: whatever a user chose, the runs read
      where: { botId, entry: { kind: { in: [LIBRARY_KIND.Outlet, LIBRARY_KIND.Domain] } } },
      include: { entry: { include: { feed: true } } },
      orderBy: { entry: { address: 'asc' } }
    })
    return rows.map(({ entry, found }) => ({
      entryId: entry.id,
      domain: entry.address,
      visibility: entry.visibility as LibraryVisibility,
      found,
      feedUrl: entry.feed === null || entry.feed.feedState === FEED_STATE.Dead ? null : entry.feed.address
    }))
  }

  async addFound(
    botId: string,
    entryId: string,
    found: FoundOutlet,
    run: { readonly id: string; readonly at: Date }
  ): Promise<void> {
    await this.database.libraryUse.createMany({
      data: [{ botId, entryId, ...columnsOf(found), found: true, foundByRun: run.id, createdAt: run.at }],
      skipDuplicates: true
    })
  }

  async updateFound(botId: string, entryId: string, found: FoundOutlet): Promise<void> {
    await this.database.libraryUse.updateMany({ where: { botId, entryId }, data: columnsOf(found) })
  }

  async wantingFeeds(): Promise<OutletToSearch[]> {
    const rows = await this.database.libraryEntry.findMany({
      where: {
        kind: LIBRARY_KIND.Outlet,
        visibility: { in: [LIBRARY_VISIBILITY.Pending, LIBRARY_VISIBILITY.Approved] },
        uses: { some: { feedLanguage: { not: null } } }
      },
      include: {
        feed: true,
        uses: { where: { feedLanguage: { not: null } }, orderBy: { createdAt: 'asc' }, take: 1 }
      },
      orderBy: { createdAt: 'asc' }
    })
    return rows.flatMap(({ id, address, addedBy, feed, feedMissing, feedByHand, feedSearchedAt, uses }) =>
      uses.map(({ feedLanguage }) => ({
        entryId: id,
        domain: address,
        addedBy,
        language: feedLanguage as BotLanguage,
        feed: {
          failedChecks: feed === null ? null : feed.failedChecks,
          missing: feedMissing as FeedMissing | null,
          byHand: feedByHand,
          searchedAt: feedSearchedAt
        }
      }))
    )
  }

  async toSearch(entryId: string): Promise<OutletToSearch | null> {
    const row = await this.database.libraryEntry.findFirst({
      where: { id: entryId, kind: LIBRARY_KIND.Outlet, visibility: { not: LIBRARY_VISIBILITY.Private } },
      include: { feed: true, uses: { where: { feedLanguage: { not: null } }, orderBy: { createdAt: 'asc' }, take: 1 } }
    })
    if (row === null) return null
    return {
      entryId: row.id,
      domain: row.address,
      addedBy: row.addedBy,
      language: (row.uses[0]?.feedLanguage as BotLanguage | undefined) ?? BOT_LANGUAGE.Ukrainian,
      feed: {
        failedChecks: row.feed === null ? null : row.feed.failedChecks,
        missing: row.feedMissing as FeedMissing | null,
        byHand: row.feedByHand,
        searchedAt: row.feedSearchedAt
      }
    }
  }

  async claimSearch(entryId: string, before: Date, at: Date): Promise<boolean> {
    const { count } = await this.database.libraryEntry.updateMany({
      where: { id: entryId, OR: [{ feedSearchedAt: null }, { feedSearchedAt: { lte: before } }] },
      data: { feedSearchedAt: at, updatedAt: at }
    })
    return count === 1
  }

  async setFeed(
    entryId: string,
    feed: { readonly feedId: string } | { readonly missing: FeedMissing },
    at: Date
  ): Promise<void> {
    await this.database.libraryEntry.update({
      where: { id: entryId },
      data: {
        ...('feedId' in feed
          ? { feedId: feed.feedId, feedMissing: null, feedByHand: false }
          : { feedId: null, feedMissing: feed.missing }),
        updatedAt: at
      }
    })
  }
}
