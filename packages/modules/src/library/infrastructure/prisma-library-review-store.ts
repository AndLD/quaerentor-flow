import {
  FEED_STATE,
  type FeedState,
  LIBRARY_KIND,
  LIBRARY_STATE_FILTER,
  LIBRARY_VISIBILITY,
  type LibraryKind,
  libraryTagsSchema,
  type LibraryStateFilter,
  type LibraryVisibility,
  VERSION_AUTHOR
} from '@quaerentor/contracts'
import { appendVersion, holdBot } from '../../bot-versions/index.js'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { usersChoosing } from './users-choosing.js'
import type { EntryWrite } from '../application/entry-write.js'
import type { EntryChange, LibraryReviewStore, ReviewedEntry } from '../application/library-review-store.js'
import { writeVisibility } from './entry-visibility.js'

/** The code of Prisma's error for a unique index that an address would break. */
const UNIQUE_VIOLATION = 'P2002'

const WITH_USES = { _count: { select: { uses: true } } } as const

type Row = Prisma.LibraryEntryGetPayload<{ include: typeof WITH_USES }>

/** A search as the text to find in a column: Prisma passes `contains` to LIKE as it is, so a `%` or a `_` is a character of the text. */
const literal = (search: string): string => search.replace(/[\\%_]/g, (character) => `\\${character}`)

const STATE_CONDITION: Record<LibraryStateFilter, Prisma.LibraryEntryWhereInput> = {
  [LIBRARY_STATE_FILTER.Any]: {},
  [LIBRARY_STATE_FILTER.Waiting]: { visibility: LIBRARY_VISIBILITY.Pending },
  [LIBRARY_STATE_FILTER.Approved]: { visibility: LIBRARY_VISIBILITY.Approved },
  [LIBRARY_STATE_FILTER.Rejected]: { visibility: LIBRARY_VISIBILITY.Rejected },
  [LIBRARY_STATE_FILTER.Dead]: { kind: LIBRARY_KIND.Feed, feedState: FEED_STATE.Dead }
}

const recordOf = (row: Row, usersChosen: number): ReviewedEntry => ({
  id: row.id,
  kind: row.kind as LibraryKind,
  address: row.address,
  name: row.name,
  visibility: row.visibility as LibraryVisibility,
  addedBy: row.addedBy,
  tags: row.tags === null ? null : libraryTagsSchema.parse(row.tags),
  feedState: row.feedState as FeedState | null,
  failedChecks: row.failedChecks,
  checkedAt: row.checkedAt,
  bots: row._count.uses,
  usersChosen,
  reviewedAt: row.reviewedAt,
  createdAt: row.createdAt
})

/** The entries of the library, read and changed for the admin's review: the private ones of the users are never among them. */
export class PrismaLibraryReviewStore implements LibraryReviewStore {
  constructor(private readonly database: Database) {}

  private async recordsOf(rows: readonly Row[]): Promise<ReviewedEntry[]> {
    const chosen = await usersChoosing(
      this.database,
      rows.map(({ id }) => id)
    )
    return rows.map((row) => recordOf(row, chosen.get(row.id) ?? 0))
  }

  async page(
    search: string,
    kind: LibraryKind | null,
    state: LibraryStateFilter,
    after: string | null,
    size: number
  ): Promise<readonly ReviewedEntry[]> {
    const cursor =
      after === null
        ? null
        : await this.database.libraryEntry.findUnique({ where: { id: after }, select: { address: true } })
    const rows = await this.database.libraryEntry.findMany({
      where: {
        visibility: { not: LIBRARY_VISIBILITY.Private },
        ...(kind !== null && { kind }),
        AND: [
          STATE_CONDITION[state],
          search === ''
            ? {}
            : {
                OR: [
                  { address: { contains: literal(search), mode: 'insensitive' } },
                  { name: { contains: literal(search), mode: 'insensitive' } }
                ]
              },
          after === null || cursor === null
            ? {}
            : { OR: [{ address: { gt: cursor.address } }, { address: cursor.address, id: { gt: after } }] }
        ]
      },
      include: WITH_USES,
      orderBy: [{ address: 'asc' }, { id: 'asc' }],
      take: size
    })
    return this.recordsOf(rows)
  }

  async find(id: string): Promise<ReviewedEntry | null> {
    const row = await this.database.libraryEntry.findFirst({
      where: { id, visibility: { not: LIBRARY_VISIBILITY.Private } },
      include: WITH_USES
    })
    return row === null ? null : ((await this.recordsOf([row]))[0] as ReviewedEntry)
  }

  setVisibility(id: string, from: LibraryVisibility, to: LibraryVisibility, at: Date): Promise<EntryWrite> {
    return writeVisibility(this.database, id, from, to, at)
  }

  async change(id: string, { name, address, tags }: EntryChange, at: Date): Promise<'changed' | 'taken' | 'gone'> {
    try {
      return await this.database.$transaction(async (transaction) => {
        // The address of an entry is part of what the versions of the bots that use it say (a private feed is stored by it), so a new address is a change of
        // theirs, made by an admin: the bots are held first, in the order of their ids, as every change of a bot's sources holds the bot before the library's
        // rows (I-207)
        const readers =
          address === undefined
            ? []
            : await transaction.$queryRaw<{ bot_id: string }[]>`
                select distinct bot_id from library_uses where entry_id = ${id}::uuid order by bot_id`
        const held = []
        for (const { bot_id: botId } of readers) {
          const bot = await holdBot(transaction, botId)
          if (bot !== null && !bot.deleted) held.push({ botId, bot })
        }
        const row = await transaction.libraryEntry.findFirst({
          where: { id, visibility: { not: LIBRARY_VISIBILITY.Private } },
          select: { kind: true }
        })
        if (row === null) return 'gone'
        // Written only while the entry is not private, which the database checks again after a write that came first (I-213): a mark set meanwhile stays
        const { count } = await transaction.libraryEntry.updateMany({
          where: { id, visibility: { not: LIBRARY_VISIBILITY.Private } },
          data: {
            ...(name !== undefined && { name }),
            ...(tags !== undefined && { tags }),
            // A feed at another address is a new feed: it has not been read, and what the old one missed does not count against it
            ...(address !== undefined && {
              address,
              ...(row.kind === LIBRARY_KIND.Feed && {
                feedState: FEED_STATE.Answering,
                failedChecks: 0,
                checkedAt: null
              })
            }),
            updatedAt: at
          }
        })
        if (count === 0) return 'gone'
        for (const { botId, bot } of held) {
          await appendVersion(transaction, botId, bot, { author: VERSION_AUTHOR.Admin, at })
        }
        return 'changed'
      })
    } catch (error) {
      // The partial unique index keeps one public entry of a kind at an address
      if (typeof error === 'object' && error !== null && (error as { code?: unknown }).code === UNIQUE_VIOLATION) {
        return 'taken'
      }
      throw error
    }
  }
}
