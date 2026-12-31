import {
  type BotLanguage,
  LIBRARY_VISIBILITY,
  type SourcesChange,
  VERSION_AUTHOR,
  VERSION_CHANGE,
  type VersionAuthor,
  type VersionChange,
  type VersionSource,
  versionSourceSchema
} from '@quaerentor/contracts'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import { withdrawPrivateFromWaiting } from './waiting-snapshot.js'

// **The writing of a version of a bot** (I-202), in one place, for every change that makes one: a save of the settings, a rename, a change of the public
// profile, a site added or taken away, and the sites that the runs found. A version holds the settings as they were saved (a copy of the newest ones where
// they did not change), and beside them who made it, the sources (the sites of the bot, chosen or found, and its private feeds), and what it changed. A change
// that changes nothing makes no version. The bot's row is held (`for update`) while a version is read and written, so two changes at once are one after the other.
//
// Every change of the sources is written with its version, in one transaction, under the hold of the bot's row (I-207): `changeSources` for a change of the
// uses alone, and the save of the settings for a feed, which changes the settings and the use of its source together. The author of a version is the one who made
// the change; no version takes the change of another, since none is written without the hold.

/** The version of a new bot's settings, as the bots module names it. */
const FIRST_VERSION = 1

type Transaction = Prisma.TransactionClient

/** The bot's row as the writing of a version reads it. */
interface HeldBot {
  readonly version: number
  readonly name: string
  readonly userId: string
  readonly deleted: boolean
}

interface HeldRow {
  readonly version: number
  readonly name: string
  readonly user_id: string
  readonly deleted_at: Date | null
}

/** Holds the row of a bot until the end of the transaction; nothing for a bot that does not exist. */
export async function holdBot(transaction: Transaction, botId: string): Promise<HeldBot | null> {
  const [row] = await transaction.$queryRaw<
    HeldRow[]
  >`select version, name, user_id, deleted_at from bots where id = ${botId}::uuid for update`
  return row === undefined
    ? null
    : { version: row.version, name: row.name, userId: row.user_id, deleted: row.deleted_at !== null }
}

/** The sources a bot has now, as a version stores them, and the run that found each one a run found. */
interface CurrentSources {
  readonly sources: VersionSource[]
  readonly runs: ReadonlyMap<string, string>
}

interface SourceRow {
  readonly kind: string
  readonly address: string
  readonly private: boolean
  readonly found_by_run: string | null
}

const keyOf = ({ kind, address }: Pick<VersionSource, 'kind' | 'address'>): string => `${kind}\n${address}`

/**
 * The sources of a bot as its set of the library says them now: its sites (outlets and domains, chosen or found), and the feeds of `configuration` (the
 * settings the version holds: a feed that only a draft has is not the bot's yet) that its user keeps private, by the mark of its use or because its entry is
 * private; the settings name a feed by its domain or by its address, and the schema ties the two together no more than a person does, so either one holds it (I-211).
 * Sorted by byte order in the database, so that the list is the same wherever it is written.
 */
export async function currentSources(
  transaction: Transaction,
  botId: string,
  configuration: unknown
): Promise<CurrentSources> {
  const rows = await transaction.$queryRaw<SourceRow[]>`
    select e.kind, e.address, (u.private or e.visibility = 'private') as private, u.found_by_run
    from library_uses u join library_entries e on e.id = u.entry_id
    where u.bot_id = ${botId}::uuid and (
      e.kind in ('outlet', 'domain')
      or (
        e.kind = 'feed' and (u.private or e.visibility = 'private')
        and jsonb_path_exists(
          ${JSON.stringify(configuration ?? {})}::jsonb,
          '$.sources.sources[*].feeds[*] ? (@.domain == $host || @.url == $address)',
          jsonb_build_object(
            'host', lower(regexp_replace(coalesce(substring(e.address from '^[a-zA-Z]+://([^/?#:]+)'), ''), '^www\\.', '')),
            'address', e.address
          )
        )
      )
    )
    order by e.kind collate "C", e.address collate "C"`
  return {
    sources: rows.map(({ kind, address, private: isPrivate }) => ({ kind, address, private: isPrivate })),
    runs: new Map(rows.flatMap((row) => (row.found_by_run === null ? [] : [[keyOf(row), row.found_by_run] as const])))
  }
}

/** The sources a version stored; none for a value that is not a list of them. */
export function storedSourcesOf(stored: unknown): VersionSource[] {
  const read = z.array(versionSourceSchema).safeParse(stored)
  return read.success ? read.data : []
}

/** What the sources of a bot gained and lost over the version before: none when they are the same. */
function sourcesChangeOf(before: readonly VersionSource[], now: CurrentSources): SourcesChange | null {
  const was = new Set(before.map((source) => `${keyOf(source)}\n${String(source.private)}`))
  const is = new Set(now.sources.map((source) => `${keyOf(source)}\n${String(source.private)}`))
  const added = now.sources
    .filter((source) => !was.has(`${keyOf(source)}\n${String(source.private)}`))
    .map((source) => ({ ...source, runId: now.runs.get(keyOf(source)) ?? null }))
  const removed = before.filter((source) => !is.has(`${keyOf(source)}\n${String(source.private)}`))
  return added.length === 0 && removed.length === 0 ? null : { added, removed }
}

/** What a change of a bot is, for the version that records it. */
export interface VersionInput {
  readonly author: VersionAuthor
  /** The user who made it, kept for a version of `author` user: the owner or an editor of the bot (task 22.1). */
  readonly authorUserId?: string | undefined
  readonly at: Date
  /** The settings to store, when they were saved; otherwise a copy of the newest ones. */
  readonly configuration?: Prisma.InputJsonValue
  /** Whether the settings differ from the newest version's, as the caller has read them. */
  readonly settingsChanged?: boolean
  /** The name the bot has after the change; the bot's own when left out. */
  readonly name?: string
  /** Whether what the public page shows (the description, the image, the cover) changed. */
  readonly profileChanged?: boolean
}

export interface WrittenVersion {
  readonly version: number
  readonly changes: readonly VersionChange[]
}

/**
 * Writes the next version of a bot when the change changes something: the settings, the name, the sources beside them or the public profile. The bot's row
 * is held by the caller (`holdBot`). Nothing is written, and nothing is returned, for a change with no effect.
 */
export async function appendVersion(
  transaction: Transaction,
  botId: string,
  held: HeldBot,
  input: VersionInput
): Promise<WrittenVersion | null> {
  const newest = await transaction.botVersion.findUnique({
    where: { botId_version: { botId, version: held.version } }
  })
  if (newest === null) return null
  const stored = storedSourcesOf(newest.sources)
  const now = await currentSources(transaction, botId, input.configuration ?? newest.configuration)
  const sourcesChange = sourcesChangeOf(stored, now)
  const renamed = input.name !== undefined && input.name !== held.name
  const changes: VersionChange[] = [
    ...(input.settingsChanged === true ? [VERSION_CHANGE.Settings] : []),
    ...(renamed ? [VERSION_CHANGE.Name] : []),
    ...(sourcesChange === null ? [] : [VERSION_CHANGE.Sources]),
    ...(input.profileChanged === true ? [VERSION_CHANGE.Profile] : [])
  ]
  if (changes.length === 0) return null
  const version = held.version + 1
  await transaction.botVersion.create({
    data: {
      botId,
      version,
      configuration: input.configuration ?? (newest.configuration as Prisma.InputJsonValue),
      createdAt: input.at,
      author: input.author,
      authorUserId: input.author === VERSION_AUTHOR.User ? (input.authorUserId ?? null) : null,
      sources: now.sources,
      changes,
      ...(sourcesChange !== null && { sourcesChange })
    }
  })
  await transaction.bot.update({
    where: { id: botId },
    data: { version, updatedAt: input.at, ...(renamed && { name: input.name }) }
  })
  return { version, changes }
}

/** One site or feed that a change puts into a bot's set of the library; a run that found it says so, with what it knows of it. */
export interface UseToAdd {
  readonly entryId: string
  readonly found?: {
    readonly runId: string
    readonly keptRuns: number
    readonly topics: readonly string[]
    readonly feedLanguage: BotLanguage | null
  }
}

/**
 * A change of a bot's set of the library, as data, which is written in the transaction of the version that records it (I-207). The steps run in this order: the
 * uses to add, the marks "private" to set, the pending entries to make private, and the uses to take away.
 */
export interface UsesChange {
  readonly add?: readonly UseToAdd[]
  readonly setPrivate?: readonly { readonly entryId: string; readonly private: boolean }[]
  /** The entries that only the bot's user added and nobody reviewed, to make private; one that was reviewed, or is private, is left. */
  readonly makePrivate?: readonly string[]
  readonly remove?: readonly string[]
  /** The sites (registrable domains) that the user took off the bot with this change: the runs never add them again (28.8). */
  readonly dismiss?: readonly string[]
}

/** Writes a change of the bot's uses in the transaction that holds the bot's row; the bot's version is the caller's. */
export async function applyUses(
  transaction: Transaction,
  botId: string,
  { add = [], setPrivate = [], makePrivate = [], remove = [], dismiss = [] }: UsesChange,
  at: Date
): Promise<void> {
  if (add.length > 0) {
    await transaction.libraryUse.createMany({
      data: add.map(({ entryId, found }) => ({
        botId,
        entryId,
        createdAt: at,
        ...(found !== undefined && {
          found: true,
          foundByRun: found.runId,
          keptRuns: found.keptRuns,
          topics: [...found.topics],
          feedLanguage: found.feedLanguage
        })
      })),
      skipDuplicates: true
    })
  }
  for (const { entryId, private: isPrivate } of setPrivate) {
    await transaction.libraryUse.updateMany({ where: { botId, entryId }, data: { private: isPrivate } })
  }
  if (makePrivate.length > 0) {
    await transaction.libraryEntry.updateMany({
      where: { id: { in: [...makePrivate] }, visibility: LIBRARY_VISIBILITY.Pending },
      data: { visibility: LIBRARY_VISIBILITY.Private, updatedAt: at }
    })
  }
  if (remove.length > 0) {
    await transaction.libraryUse.deleteMany({ where: { botId, entryId: { in: [...remove] } } })
  }
  if (dismiss.length > 0) {
    await transaction.botDismissed.createMany({
      data: dismiss.map((domain) => ({ botId, domain, createdAt: at })),
      skipDuplicates: true
    })
  }
  // A source that is private now leaves the update that waits for a review, in this transaction (I-210); only an added or marked use can make one so
  if (add.length > 0 || setPrivate.length > 0 || makePrivate.length > 0)
    await withdrawPrivateFromWaiting(transaction, botId)
}

/**
 * Changes the uses of a bot's set of the library and writes the version that this change makes, in one transaction under the hold of the bot's row, so that
 * the sources and their version stand or fall together (I-207). Two changes at the same moment are two versions, each by its own author. Nothing is written
 * for a bot that is gone; no version when the change changes no source.
 */
export async function changeSources(
  database: Pick<Database, '$transaction'>,
  botId: string,
  input: {
    readonly author: VersionAuthor
    readonly authorUserId?: string | undefined
    readonly at: Date
    readonly uses: UsesChange
  }
): Promise<WrittenVersion | null> {
  return database.$transaction(async (transaction) => {
    const held = await holdBot(transaction, botId)
    if (held === null || held.deleted) return null
    await applyUses(transaction, botId, input.uses, input.at)
    return appendVersion(transaction, botId, held, {
      author: input.author,
      authorUserId: input.authorUserId,
      at: input.at
    })
  })
}

/**
 * Makes the sources of a bot as its set of the library says them now the sources of its newest version, as a version of its own when they differ: by the
 * service when the runs changed them, by the user or an admin when they did. Nothing for a bot that is gone, or whose sources are the same. A new bot that
 * has no run yet (the copy of a public bot, which takes its sources after its first version) takes them into that first version (`into: 'first'`), and a bot
 * that was imported with its sites into its newest one (`into: 'newest'`).
 */
export async function reconcileSources(
  transaction: Transaction,
  botId: string,
  input: {
    readonly author: VersionAuthor
    readonly authorUserId?: string | undefined
    readonly at: Date
    readonly into?: 'first' | 'newest'
  }
): Promise<WrittenVersion | null> {
  const held = await holdBot(transaction, botId)
  if (held === null || held.deleted) return null
  if (input.into === 'newest' || (input.into === 'first' && held.version === FIRST_VERSION)) {
    const first = await transaction.botVersion.findUnique({
      where: { botId_version: { botId, version: held.version } }
    })
    const now = await currentSources(transaction, botId, first?.configuration)
    if (first === null || isDeepStrictEqual(storedSourcesOf(first.sources), now.sources)) return null
    await transaction.botVersion.update({
      where: { botId_version: { botId, version: held.version } },
      data: {
        sources: now.sources,
        ...(now.sources.length > 0 && { sourcesChange: sourcesChangeOf([], now) ?? Prisma.JsonNull })
      }
    })
    return { version: held.version, changes: [VERSION_CHANGE.Sources] }
  }
  return appendVersion(transaction, botId, held, {
    author: input.author,
    authorUserId: input.authorUserId,
    at: input.at
  })
}

/** Whether every version of a bot after `version`, up to its newest, was made by the service by itself: a save over `version` still holds. */
export async function onlyAutomaticSince(
  database: Pick<Transaction, 'botVersion'>,
  botId: string,
  version: number,
  newest: number
): Promise<boolean> {
  if (version >= newest) return version === newest
  const others = await database.botVersion.count({
    where: {
      botId,
      version: { gt: version, lte: newest },
      // A version of the service that changed the settings (a handover that took out the digest) is no automatic one
      OR: [{ author: { not: VERSION_AUTHOR.Service } }, { changes: { has: VERSION_CHANGE.Settings } }]
    }
  })
  return others === 0
}

/**
 * Whether what a page read of a bot at `version` still holds: every version after it, up to the newest, was made by the service by itself, or changed
 * something other than the settings (a site by hand, a name, the public profile). Only a change of the settings is in the way of a save (I-202), and a
 * version of the service that says it changed them is one (a handover takes the digest out, task 22.6).
 * Versions before this rule have no list of changes, and count as changes of the settings.
 */
export async function settingsUnchangedSince(
  database: Pick<Transaction, 'botVersion'>,
  botId: string,
  version: number,
  newest: number
): Promise<boolean> {
  if (version >= newest) return version === newest
  const later = await database.botVersion.findMany({
    where: { botId, version: { gt: version, lte: newest } },
    select: { author: true, changes: true }
  })
  // A version of the service counts as a change of the settings when it says so (a handover that took out the digest); the sources that the runs find do not
  return later.every(({ author, changes }) =>
    author === VERSION_AUTHOR.Service
      ? !changes.includes(VERSION_CHANGE.Settings)
      : changes.length > 0 && !changes.includes(VERSION_CHANGE.Settings)
  )
}
