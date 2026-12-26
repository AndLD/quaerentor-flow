import {
  FEED_MISSING,
  type FeedMissing,
  type FeedState,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type LibraryVisibility,
  type OutletFeedFilter,
  OUTLET_FEED_FILTER
} from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { EntryWrite } from '../application/entry-write.js'
import type { LibraryAdminStore, OutletRecord } from '../application/library-admin-store.js'
import { writeVisibility } from './entry-visibility.js'

/** The most topics of an outlet that the list names. */
const TOPICS_SHOWN = 6

const INCLUDE = { feed: true, uses: { select: { found: true, keptRuns: true, topics: true } } } as const

type Row = Prisma.LibraryEntryGetPayload<{ include: typeof INCLUDE }>

/** What the library holds of a site: an outlet, or a domain, which the runs read alike. */
const SITE_KINDS = [LIBRARY_KIND.Outlet, LIBRARY_KIND.Domain]

/** A search as the text to find in a column: Prisma passes `contains` to LIKE as it is, so a `%` or a `_` is a character of the text. */
const literal = (search: string): string => search.replace(/[\\%_]/g, (character) => `\\${character}`)

const FEED_CONDITION: Record<OutletFeedFilter, Prisma.LibraryEntryWhereInput> = {
  [OUTLET_FEED_FILTER.Any]: {},
  [OUTLET_FEED_FILTER.With]: { feedId: { not: null } },
  [OUTLET_FEED_FILTER.Without]: { feedId: null },
  [OUTLET_FEED_FILTER.Dead]: { feed: { is: { feedState: 'dead' } } }
}

/** The topics of the bots' uses together, the most often named first. */
function topicsOf(uses: Row['uses']): string[] {
  const counts = new Map<string, number>()
  for (const topic of uses.flatMap((use) => use.topics)) counts.set(topic, (counts.get(topic) ?? 0) + 1)
  return [...counts]
    .sort(([first, a], [second, b]) => b - a || first.localeCompare(second))
    .slice(0, TOPICS_SHOWN)
    .map(([topic]) => topic)
}

const recordOf = (row: Row): OutletRecord => ({
  id: row.id,
  domain: row.address,
  visibility: row.visibility as LibraryVisibility,
  addedBy: row.addedBy,
  bots: row.uses.length,
  foundBy: row.uses.filter((use) => use.found).length,
  keptRuns: row.uses.reduce((sum, use) => sum + use.keptRuns, 0),
  topics: topicsOf(row.uses),
  feed:
    row.feed === null
      ? null
      : {
          id: row.feed.id,
          address: row.feed.address,
          state: row.feed.feedState as FeedState,
          checkedAt: row.feed.checkedAt,
          byHand: row.feedByHand
        },
  missing: row.feedMissing as FeedMissing | null,
  searchedAt: row.feedSearchedAt
})

/** The outlets of the library and the bots' owners, read and changed for the admin area. */
export class PrismaLibraryAdminStore implements LibraryAdminStore {
  constructor(private readonly database: Database) {}

  async page(
    search: string,
    feed: OutletFeedFilter,
    after: string | null,
    size: number
  ): Promise<readonly OutletRecord[]> {
    const rows = await this.database.libraryEntry.findMany({
      where: {
        kind: { in: SITE_KINDS },
        visibility: { not: LIBRARY_VISIBILITY.Private },
        AND: [
          FEED_CONDITION[feed],
          search === '' ? {} : { address: { contains: literal(search), mode: 'insensitive' } },
          after === null ? {} : { address: { gt: after } }
        ]
      },
      include: INCLUDE,
      orderBy: [{ address: 'asc' }, { id: 'asc' }],
      take: size
    })
    return rows.map(recordOf)
  }

  async find(id: string): Promise<OutletRecord | null> {
    const row = await this.database.libraryEntry.findFirst({
      where: { id, kind: { in: SITE_KINDS }, visibility: { not: LIBRARY_VISIBILITY.Private } },
      include: INCLUDE
    })
    return row === null ? null : recordOf(row)
  }

  setVisibility(id: string, from: LibraryVisibility, to: LibraryVisibility, at: Date): Promise<EntryWrite> {
    return writeVisibility(this.database, id, from, to, at)
  }

  async chooseFeed(id: string, feedId: string, at: Date): Promise<boolean> {
    const { count } = await this.database.libraryEntry.updateMany({
      where: { id, visibility: { not: LIBRARY_VISIBILITY.Private } },
      data: { feedId, feedMissing: null, feedByHand: true, updatedAt: at }
    })
    return count > 0
  }

  async takeFeed(id: string, at: Date): Promise<boolean> {
    const { count } = await this.database.libraryEntry.updateMany({
      where: { id, visibility: { not: LIBRARY_VISIBILITY.Private } },
      data: { feedId: null, feedMissing: FEED_MISSING.Removed, feedByHand: false, updatedAt: at }
    })
    return count > 0
  }

  async ownerOf(botId: string): Promise<string | null> {
    const bot = await this.database.bot.findFirst({ where: { id: botId, deletedAt: null }, select: { userId: true } })
    return bot?.userId ?? null
  }
}
