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
import { usersChoosing } from './users-choosing.js'

const WITH_USES = { _count: { select: { uses: true } } } as const

type Row = Prisma.LibraryEntryGetPayload<{ include: typeof WITH_USES }>

const entryOf = (row: Row, usersChosen: number): LibraryEntry => ({
  id: row.id,
  kind: row.kind as LibraryKind,
  address: row.address,
  name: row.name,
  visibility: row.visibility as LibraryVisibility,
  addedBy: row.addedBy,
  tags: row.tags === null ? null : libraryTagsSchema.parse(row.tags),
  feedState: row.feedState as FeedState | null,
  failedChecks: row.failedChecks,
  botsUsing: row._count.uses,
  usersChosen
})

/** The library in the store. */
export class PrismaLibraryRepository implements LibraryRepository {
  constructor(private readonly database: Database) {}

  /** The entries of the rows, each with the number of users who chose it. */
  private async entriesOf(rows: readonly Row[]): Promise<LibraryEntry[]> {
    const chosen = await usersChoosing(
      this.database,
      rows.map(({ id }) => id)
    )
    return rows.map((row) => entryOf(row, chosen.get(row.id) ?? 0))
  }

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
    return { entry: (await this.entriesOf([row]))[0] as LibraryEntry, created: count === 1 }
  }

  async get(id: string): Promise<LibraryEntry | null> {
    const row = await this.database.libraryEntry.findUnique({ where: { id }, include: WITH_USES })
    return row === null ? null : ((await this.entriesOf([row]))[0] as LibraryEntry)
  }

  async publicAt(kind: LibraryKind, address: string): Promise<LibraryEntry | null> {
    const row = await this.database.libraryEntry.findFirst({
      where: { kind, address, visibility: { not: LIBRARY_VISIBILITY.Private } },
      include: WITH_USES
    })
    return row === null ? null : ((await this.entriesOf([row]))[0] as LibraryEntry)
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
    const entries = new Map((await this.entriesOf(rows.map(({ entry }) => entry))).map((entry) => [entry.id, entry]))
    return rows.map(({ entry, found, private: isPrivate, starter }) => ({
      entry: entries.get(entry.id) as LibraryEntry,
      found,
      private: isPrivate,
      // Only a use that the service gave at the bot's start has the mark (28.9)
      ...(starter && { starter: true })
    }))
  }

  async addUse(botId: string, entryId: string, at: Date, found = false): Promise<void> {
    await this.database.libraryUse.createMany({
      data: [{ botId, entryId, found, createdAt: at }],
      skipDuplicates: true
    })
  }

  async copyUses(fromBotId: string, toBotId: string, at: Date): Promise<void> {
    const [rows, copy] = await Promise.all([
      this.database.libraryUse.findMany({ where: { botId: fromBotId }, include: { entry: true } }),
      this.database.bot.findUnique({ where: { id: toBotId }, select: { userId: true } })
    ])
    // A private feed is its author's: a copy that another user makes (a guest of the bot) takes none, since its address may hold a key (task 22.1)
    const taken = rows.filter(
      ({ entry }) => entry.visibility !== LIBRARY_VISIBILITY.Private || entry.addedBy === copy?.userId
    )
    await this.database.libraryUse.createMany({
      data: taken.map(({ entryId, found, keptRuns, topics, foundByRun, feedLanguage, private: hidden }) => ({
        entryId,
        botId: toBotId,
        found,
        keptRuns,
        topics,
        foundByRun,
        feedLanguage,
        private: hidden,
        createdAt: at
      })),
      skipDuplicates: true
    })
  }

  async addedBy(userId: string): Promise<LibraryEntry[]> {
    const rows = await this.database.libraryEntry.findMany({ where: { addedBy: userId }, include: WITH_USES })
    return this.entriesOf(rows)
  }

  async suggestible(users: number): Promise<LibraryEntry[]> {
    const rows = await this.database.libraryEntry.findMany({
      where: {
        visibility: { in: [LIBRARY_VISIBILITY.Approved, LIBRARY_VISIBILITY.Pending] },
        // A domain or an outlet has no feed state: a null is not dead
        OR: [{ feedState: null }, { feedState: { not: FEED_STATE.Dead } }]
      },
      include: WITH_USES
    })
    return (await this.entriesOf(rows)).filter(
      (entry) => entry.visibility === LIBRARY_VISIBILITY.Approved || entry.usersChosen >= users
    )
  }

  async feeds(): Promise<LibraryEntry[]> {
    const rows = await this.database.libraryEntry.findMany({
      where: { kind: LIBRARY_KIND.Feed, visibility: { not: LIBRARY_VISIBILITY.Rejected } },
      include: WITH_USES
    })
    return this.entriesOf(rows)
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
