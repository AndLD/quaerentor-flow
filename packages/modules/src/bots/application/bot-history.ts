import {
  type AreaChange,
  type ChangeMarks,
  BOT_VERSIONS_PAGE_SIZE,
  type BotVersionDetail,
  type BotVersionPage,
  type BotVersionSummary,
  configurationChangesOf,
  MAX_VERSION_NUMBER,
  readStoredConfiguration,
  safeAddress,
  sourcesChangeSchema,
  VERSION_AREA,
  VERSION_AREAS,
  VERSION_AUTHOR,
  VERSION_CHANGE,
  VERSION_GUEST,
  VERSION_MAKER,
  type VersionArea,
  type VersionGuest,
  type VersionMaker,
  type VersionSite,
  type VersionSource
} from '@quaerentor/contracts'
import {
  isHidden,
  isKeptListedSite,
  isOnKeptFeedSite,
  type KeptSources,
  keptOf,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  normalizedAddress,
  type SourceUse
} from '@quaerentor/kernel'
import { storedSourcesOf } from '../../bot-versions/index.js'

// The history of a bot's versions (I-204): the table of them and one of them opened, each compared with the version before it. The comparison is the
// contracts' (`configurationChangesOf`); this reads the rows, says who made each and which sites it added and took away, and hides what is never shown.

/** A version as the store holds it. */
export interface VersionRow {
  readonly version: number
  readonly createdAt: Date
  readonly author: string
  readonly changes: readonly string[]
  readonly configuration: unknown
  readonly sources: unknown
  readonly sourcesChange: unknown
  /** Who saved it, where a user did; none where nobody is kept (an account that was erased, or a version made before authors were kept). */
  readonly authorUserId?: string | null
  /** The owner of the bot the version is of. */
  readonly ownerId?: string
}

/** What the history reads. A version below 1 is the settings that a test run took from a draft, which is no version of the bot, and is never read. */
export interface BotHistoryStore {
  /** Whether the bot is there, not deleted, and the user's when `userId` is named. */
  hasBot(userId: string | null, botId: string): Promise<boolean>
  /** The versions below `below` (all when none), the newest first, `count` of them. */
  versionsBelow(botId: string, below: number | undefined, count: number): Promise<VersionRow[]>
  findVersion(botId: string, version: number): Promise<VersionRow | null>
  /**
   * The stored sources of the versions that keep any source private, and nothing else of them (not the settings): the bot's whole history, so that a bot with
   * very many versions is read as fast as one with few.
   */
  versionSourcesWithPrivate(botId: string): Promise<unknown[]>
  /** The users who have access to the bot as guests now. */
  guestIds(botId: string): Promise<ReadonlySet<string>>
  /** Which of the runs are of this bot and still there: a run that was erased is not named. */
  runsThere(botId: string, runIds: readonly string[]): Promise<ReadonlySet<string>>
}

/** The token of `BotHistory` among the providers. */
export const BOT_HISTORY = Symbol('BotHistory')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Who made a version. A version with no list of changes was made before the list was kept, or by `0.2.7`, and its author is the store's default, so that
 * nothing is known of it.
 */
export function makerOf(row: Pick<VersionRow, 'author' | 'changes'>): VersionMaker {
  if (row.changes.length === 0) return VERSION_MAKER.Unknown
  if (row.author === VERSION_AUTHOR.Admin) return VERSION_MAKER.Admin
  if (row.author === VERSION_AUTHOR.Service) return VERSION_MAKER.Service
  return row.author === VERSION_AUTHOR.User ? VERSION_MAKER.User : VERSION_MAKER.Unknown
}

/**
 * The sources that are private in the history that is read: a source that its user marked private later is private in the older versions too (I-205).
 * For the user it is what the bot keeps private now; for the admin area (no user named) it is what any version of the bot kept private, whether the newest
 * version still names it or not (I-218), and a source that was made public again stays in it: the safe side.
 */
interface PrivateNow {
  readonly feeds: ReadonlySet<string>
  readonly sites: ReadonlySet<string>
  /**
   * For the admin area alone (I-219): what the kernel's one rule keeps from the public, over the sources that any version kept private. It also tells a site
   * of a private feed, a domain that a list names, and a feed whose address changed on the site of a private feed. The user's own history reads none of it.
   */
  readonly kept: KeptSources | null
}

const siteKey = (kind: string, address: string): string => `${kind}\n${address}`

/** A source of a version as the kernel's rule reads it: the stored mark already holds the entry's own privacy, so the entry itself is told approved. */
const useOf = ({ kind, address, private: isPrivate }: VersionSource, found: boolean): SourceUse => ({
  entry: { kind: kindOf(kind), address, visibility: LIBRARY_VISIBILITY.Approved },
  found,
  private: isPrivate
})

const kindOf = (kind: string): SourceUse['entry']['kind'] =>
  kind === LIBRARY_KIND.Feed
    ? LIBRARY_KIND.Feed
    : kind === LIBRARY_KIND.Outlet
      ? LIBRARY_KIND.Outlet
      : LIBRARY_KIND.Domain

function privateIn(stored: readonly unknown[], admin: boolean): PrivateNow {
  const sources = stored.flatMap((each) => storedSourcesOf(each))
  const kept = sources.filter((source) => source.private)
  return {
    feeds: new Set(kept.filter((source) => source.kind === LIBRARY_KIND.Feed).map(({ address }) => address)),
    sites: new Set(kept.map(({ kind, address }) => siteKey(kind, address))),
    kept: admin ? keptOf(sources.map((source) => useOf(source, false))) : null
  }
}

/** A domain that a list names, as the library keeps addresses: a name that is no address is read as it stands. */
const listedSite = (site: string): string => normalizedAddress(LIBRARY_KIND.Domain, site) ?? site.trim().toLowerCase()

/** Whether the admin area is told a site as private, by the rule of the kernel: one that was found is read on the safe side where it is not known (a site that was taken away). */
const isKeptSite = (kind: string, address: string, isPrivate: boolean, found: boolean, kept: KeptSources): boolean =>
  isHidden(useOf({ kind, address, private: isPrivate }, found), kept)

/** Whether the private feeds of a version, or those that the bot keeps private now, make a feed of its settings private. */
function marksOf(row: VersionRow, now: PrivateNow): ChangeMarks {
  const privateFeeds = new Set([
    ...now.feeds,
    ...storedSourcesOf(row.sources).flatMap((source) =>
      source.kind === LIBRARY_KIND.Feed && source.private ? [source.address] : []
    )
  ])
  const { kept } = now
  return {
    isPrivateFeed: (url, domain) =>
      privateFeeds.has(normalizedAddress(LIBRARY_KIND.Feed, url) ?? url) ||
      (kept !== null && (isOnKeptFeedSite(url, kept) || (domain !== undefined && isOnKeptFeedSite(domain, kept)))),
    ...(kept !== null && { isPrivateSite: (site) => isKeptListedSite(listedSite(site), kept) })
  }
}

/** The places that the version's own list of changes names and the settings cannot tell: the name and the public page. */
function namedPlacesOf(row: VersionRow): VersionArea[] {
  return [
    ...(row.changes.includes(VERSION_CHANGE.Name) ? [VERSION_AREA.Name] : []),
    ...(row.changes.includes(VERSION_CHANGE.Profile) ? [VERSION_AREA.Profile] : [])
  ]
}

interface Comparison {
  readonly unreadable: boolean
  readonly changes: AreaChange[]
}

function inOrder(changes: readonly AreaChange[]): AreaChange[] {
  return [...changes].sort((first, second) => VERSION_AREAS.indexOf(first.area) - VERSION_AREAS.indexOf(second.area))
}

/** A version against the one before it: its places with their lines; no lines for the places that are only named (the name, the public page, the sites). */
function compare(row: VersionRow, before: VersionRow | null, kept: PrivateNow): Comparison {
  if (before === null) return { unreadable: false, changes: [] }
  const now = readStoredConfiguration(row.configuration)
  const then = readStoredConfiguration(before.configuration)
  const found: AreaChange[] =
    now.readable && then.readable
      ? configurationChangesOf(then.configuration, now.configuration, {
          before: marksOf(before, kept),
          after: marksOf(row, kept)
        })
      : []
  const named = [
    ...namedPlacesOf(row),
    ...(row.changes.includes(VERSION_CHANGE.Sources) ? [VERSION_AREA.Sources] : [])
  ].filter((area) => !found.some((change) => change.area === area))
  return {
    unreadable: !now.readable || !then.readable,
    changes: inOrder([...found, ...named.map((area) => ({ area, removed: [], added: [] }))])
  }
}

/**
 * Whether a version that a user saved is by a guest of the bot: one who has the access still, or a former guest (their access ended, or their account was erased).
 * The owner's own, the first version of a bot (the owner makes it) and the versions that nobody made by a user say none.
 */
export function guestOf(row: VersionRow, first: boolean, guests: ReadonlySet<string>): VersionGuest | null {
  if (first || makerOf(row) !== VERSION_MAKER.User || row.ownerId === undefined) return null
  if (row.authorUserId === row.ownerId) return null
  return row.authorUserId != null && guests.has(row.authorUserId) ? VERSION_GUEST.Guest : VERSION_GUEST.Former
}

function summaryOf(
  row: VersionRow,
  comparison: Comparison,
  first: boolean,
  guests: ReadonlySet<string>
): BotVersionSummary {
  return {
    version: row.version,
    at: row.createdAt.toISOString(),
    maker: makerOf(row),
    byGuest: guestOf(row, first, guests),
    first,
    areas: comparison.changes.map(({ area }) => area),
    unreadable: comparison.unreadable
  }
}

/** The sites that a version added and took away, by what its change of the sources says: one that has none says nothing of them, and no address shows a query. */
function sitesOf(
  row: VersionRow,
  there: ReadonlySet<string>,
  now: PrivateNow
): { known: boolean; added: VersionSite[]; removed: VersionSite[] } {
  const known = row.changes.length > 0
  const read = known ? sourcesChangeSchema.safeParse(row.sourcesChange) : null
  if (read === null || !read.success) return { known, added: [], removed: [] }
  // A site that a run found is on the site of a private feed kept with it; one that was taken away does not say who chose it, so it is read as found
  const shown = (source: VersionSource, found: boolean): Omit<VersionSite, 'runId'> => ({
    kind: source.kind,
    address: safeAddress(source.address),
    private:
      source.private ||
      now.sites.has(siteKey(source.kind, source.address)) ||
      (now.kept !== null && isKeptSite(source.kind, source.address, source.private, found, now.kept))
  })
  return {
    known,
    added: read.data.added.map((source) => ({
      ...shown(source, source.runId !== null),
      runId: source.runId !== null && there.has(source.runId) ? source.runId : null
    })),
    removed: read.data.removed.map((source) => ({ ...shown(source, true), runId: null }))
  }
}

/** The runs that the sites of a version name, to be looked up once. */
const runsNamedBy = (row: VersionRow): string[] => {
  const read = sourcesChangeSchema.safeParse(row.sourcesChange)
  return read.success ? read.data.added.flatMap(({ runId }) => (runId === null ? [] : [runId])) : []
}

/**
 * The versions of a bot with what each changed, for the cabinet and the admin area. `userId` null reads any bot (the admin area, which checks its own
 * permission); a user's id reads only that user's bots, and nothing for another's.
 */
export class BotHistory {
  constructor(private readonly store: BotHistoryStore) {}

  /** A page of versions below `after`, the newest first; nothing when there is no such bot. */
  async page(userId: string | null, botId: string, after?: number): Promise<BotVersionPage | null> {
    if (!UUID.test(botId) || !(await this.store.hasBot(userId, botId))) return null
    // One more than a page: its last is the version before the page's last, which that one is compared with, and its presence says there is a next page
    const rows = await this.store.versionsBelow(botId, after, BOT_VERSIONS_PAGE_SIZE + 1)
    const now = await this.privateNow(userId, botId)
    const guests = await this.store.guestIds(botId)
    const shown = rows.slice(0, BOT_VERSIONS_PAGE_SIZE)
    const versions = shown.map((row, index) => {
      const before = rows[index + 1] ?? null
      return summaryOf(row, compare(row, before, now), before === null, guests)
    })
    const last = shown.at(-1)
    return { versions, next: rows.length > BOT_VERSIONS_PAGE_SIZE && last !== undefined ? last.version : null }
  }

  /** One version opened to its changes; nothing when there is no such bot or version. */
  async detail(userId: string | null, botId: string, version: number): Promise<BotVersionDetail | null> {
    if (!UUID.test(botId) || !Number.isSafeInteger(version) || version < 1 || version > MAX_VERSION_NUMBER) return null
    if (!(await this.store.hasBot(userId, botId))) return null
    const row = await this.store.findVersion(botId, version)
    if (row === null) return null
    const before = (await this.store.versionsBelow(botId, version, 1))[0] ?? null
    const now = await this.privateNow(userId, botId)
    const comparison = compare(row, before, now)
    const there = await this.store.runsThere(botId, runsNamedBy(row))
    return {
      ...summaryOf(row, comparison, before === null, await this.store.guestIds(botId)),
      changes: comparison.changes,
      sites: sitesOf(row, there, now),
      previous: before?.version ?? null
    }
  }

  /** What is told as private in every version that names it: what the newest version keeps private for a user, what any version kept private for the admin area. */
  private async privateNow(userId: string | null, botId: string): Promise<PrivateNow> {
    if (userId === null) return privateIn(await this.store.versionSourcesWithPrivate(botId), true)
    const [newest] = await this.store.versionsBelow(botId, undefined, 1)
    return privateIn([newest?.sources], false)
  }
}
