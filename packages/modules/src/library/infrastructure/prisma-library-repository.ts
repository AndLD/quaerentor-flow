import {
  FEED_STATE,
  type FeedState,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type LibraryKind,
  libraryTagsSchema,
  type LibraryTags,
  type LibraryVisibility
} from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { BotEntry, LibraryRepository, NewLibraryEntry } from '../application/library-repository.js'
import type { LibraryEntry } from '../domain/library-entry.js'

const WITH_USES = { _count: { select: { uses: true } } } as const

type Row = Prisma.LibraryEntryGetPayload<{ include: typeof WITH_USES }>

const entryOf = (row: Row): LibraryEntry => ({
  id: row.id,
  kind: row.kind as LibraryKind,
  address: row.address,
  name: row.name,
  visibility: row.visibility as LibraryVisibility,
  addedBy: row.addedBy,
  tags: row.tags === null ? null : libraryTagsSchema.parse(row.tags),
  feedState: row.feedState as FeedState | null,
  failedChecks: row.failedChecks,
  botsUsing: row._count.uses
})

/** The library in the store. */
export class PrismaLibraryRepository implements LibraryRepository {
  constructor(private readonly database: Database) {}

  async add({
    id,
    kind,
    address,
    name,
    visibility,
    addedBy,
    at
  }: NewLibraryEntry): Promise<{ readonly entry: LibraryEntry; readonly created: boolean }> {
    // The partial unique index keeps one public entry an address: a second one is skipped, and the first is given
    const { count } = await this.database.libraryEntry.createMany({
      data: [
        {
          id,
          kind,
          address,
          name,
          visibility,
          addedBy,
          ...(kind === LIBRARY_KIND.Feed && { feedState: FEED_STATE.Answering }),
          createdAt: at,
          updatedAt: at
        }
      ],
      skipDuplicates: true
    })
    const row =
      count === 1
        ? await this.database.libraryEntry.findUniqueOrThrow({ where: { id }, include: WITH_USES })
        : await this.database.libraryEntry.findFirstOrThrow({
            where: { kind, address, visibility: { not: LIBRARY_VISIBILITY.Private } },
            include: WITH_USES
          })
    return { entry: entryOf(row), created: count === 1 }
  }

  async get(id: string): Promise<LibraryEntry | null> {
    const row = await this.database.libraryEntry.findUnique({ where: { id }, include: WITH_USES })
    return row === null ? null : entryOf(row)
  }

  async approvedAt(kind: LibraryKind, address: string): Promise<LibraryEntry | null> {
    const row = await this.database.libraryEntry.findFirst({
      where: {
        kind,
        address,
        visibility: LIBRARY_VISIBILITY.Approved,
        OR: [{ feedState: null }, { feedState: { not: FEED_STATE.Dead } }]
      },
      include: WITH_USES
    })
    return row === null ? null : entryOf(row)
  }

  async review(id: string, verdict: LibraryVisibility, at: Date): Promise<LibraryEntry | null> {
    const { count } = await this.database.libraryEntry.updateMany({
      where: { id, visibility: LIBRARY_VISIBILITY.Pending },
      data: { visibility: verdict, reviewedAt: at, updatedAt: at }
    })
    return count === 1 ? this.get(id) : null
  }

  async setTags(id: string, tags: LibraryTags, at: Date): Promise<void> {
    await this.database.libraryEntry.update({ where: { id }, data: { tags, updatedAt: at } })
  }

  async useBy(botId: string, entryIds: readonly string[], at: Date): Promise<void> {
    await this.database.$transaction([
      // The outlets that the bot's runs found are not the user's choice, and stay
      this.database.libraryUse.deleteMany({ where: { botId, found: false, entryId: { notIn: [...entryIds] } } }),
      this.database.libraryUse.createMany({
        data: entryIds.map((entryId) => ({ entryId, botId, createdAt: at })),
        skipDuplicates: true
      })
    ])
  }

  async usesOf(botId: string): Promise<BotEntry[]> {
    const rows = await this.database.libraryUse.findMany({
      where: { botId },
      include: { entry: { include: WITH_USES } },
      orderBy: { entry: { address: 'asc' } }
    })
    return rows.map(({ entry, found, private: isPrivate }) => ({ entry: entryOf(entry), found, private: isPrivate }))
  }

  async addUse(botId: string, entryId: string, at: Date): Promise<void> {
    await this.database.libraryUse.createMany({ data: [{ botId, entryId, createdAt: at }], skipDuplicates: true })
  }

  async setUsePrivate(botId: string, entryId: string, isPrivate: boolean): Promise<void> {
    await this.database.libraryUse.updateMany({ where: { botId, entryId }, data: { private: isPrivate } })
  }

  async makePrivate(id: string, at: Date): Promise<void> {
    await this.database.libraryEntry.updateMany({
      where: { id, visibility: LIBRARY_VISIBILITY.Pending },
      data: { visibility: LIBRARY_VISIBILITY.Private, updatedAt: at }
    })
  }

  async stopUsing(botId: string, entryIds: readonly string[]): Promise<void> {
    await this.database.libraryUse.deleteMany({ where: { botId, entryId: { in: [...entryIds] } } })
  }

  async copyUses(fromBotId: string, toBotId: string, at: Date): Promise<void> {
    const rows = await this.database.libraryUse.findMany({ where: { botId: fromBotId } })
    await this.database.libraryUse.createMany({
      data: rows.map((row) => ({ ...row, botId: toBotId, createdAt: at })),
      skipDuplicates: true
    })
  }

  async addedBy(userId: string): Promise<LibraryEntry[]> {
    const rows = await this.database.libraryEntry.findMany({ where: { addedBy: userId }, include: WITH_USES })
    return rows.map(entryOf)
  }

  async suggestible(bots: number): Promise<LibraryEntry[]> {
    const rows = await this.database.libraryEntry.findMany({
      where: {
        visibility: { in: [LIBRARY_VISIBILITY.Approved, LIBRARY_VISIBILITY.Pending] },
        // A domain or an outlet has no feed state: a null is not dead
        OR: [{ feedState: null }, { feedState: { not: FEED_STATE.Dead } }]
      },
      include: WITH_USES
    })
    return rows
      .map(entryOf)
      .filter((entry) => entry.visibility === LIBRARY_VISIBILITY.Approved || entry.botsUsing >= bots)
  }

  async feeds(): Promise<LibraryEntry[]> {
    const rows = await this.database.libraryEntry.findMany({
      where: { kind: LIBRARY_KIND.Feed, visibility: { not: LIBRARY_VISIBILITY.Rejected } },
      include: WITH_USES
    })
    return rows.map(entryOf)
  }

  async readersOf(entryId: string): Promise<{ userId: string; botId: string }[]> {
    const uses = await this.database.libraryUse.findMany({ where: { entryId }, select: { botId: true } })
    const bots = await this.database.bot.findMany({
      where: { id: { in: uses.map(({ botId }) => botId) }, deletedAt: null },
      select: { id: true, userId: true }
    })
    return bots.map(({ id, userId }) => ({ botId: id, userId }))
  }

  async saveCheck(
    id: string,
    check: { readonly feedState: FeedState; readonly failedChecks: number },
    at: Date
  ): Promise<void> {
    await this.database.libraryEntry.update({ where: { id }, data: { ...check, checkedAt: at, updatedAt: at } })
  }
}
