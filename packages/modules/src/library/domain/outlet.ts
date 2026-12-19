import { FEED_MISSING, type FeedMissing, isBlockedDomain, outletDomainOf } from '@quaerentor/kernel'

// 0.1.0's rules of the outlets that the runs find (its tasks 8.5 and 8.8), for the bots of the shared library (I-43).

/** A host whose items a bot's runs kept: the runs that kept a piece of it, and the topics of those. */
export interface KeptHost {
  readonly host: string
  readonly runIds: readonly string[]
  readonly topics: readonly string[]
}

/** How an outlet's items fared in a bot's runs: in how many of them the selection kept a piece of it, and in which topics. */
export interface KeptOutlet {
  readonly domain: string
  readonly runs: number
  readonly topics: readonly string[]
}

/** The numbers of a bot's configuration that say when an outlet is added, and which never is. */
export interface OutletRules {
  readonly minKeptRuns: number
  readonly maxAdded: number
  readonly neverAdd: readonly string[]
}

/** One entry for each outlet, the hosts of its domain taken as one: the runs and the topics of each together. */
export function mergeKeptHosts(kept: readonly KeptHost[]): KeptOutlet[] {
  const byDomain = new Map<string, { runIds: Set<string>; topics: Set<string> }>()
  for (const { host, runIds, topics } of kept) {
    const domain = outletDomainOf(host)
    const entry = byDomain.get(domain) ?? { runIds: new Set<string>(), topics: new Set<string>() }
    for (const runId of runIds) entry.runIds.add(runId)
    for (const topic of topics) entry.topics.add(topic)
    byDomain.set(domain, entry)
  }
  return [...byDomain].map(([domain, { runIds, topics }]) => ({
    domain,
    runs: runIds.size,
    topics: [...topics].sort()
  }))
}

/**
 * The outlets a bot may get: those kept in enough of its runs that are not its own yet, not blocked and not of `neverAdd`, the most kept first
 * (then by domain). A domain with no dot is an address of no site.
 */
export function outletsToAdd(
  kept: readonly KeptOutlet[],
  known: ReadonlySet<string>,
  blocked: readonly string[],
  { minKeptRuns, neverAdd }: OutletRules
): KeptOutlet[] {
  return kept
    .filter(
      ({ domain, runs }) =>
        runs >= minKeptRuns && !known.has(domain) && !isBlockedDomain(domain, [...blocked, ...neverAdd])
    )
    .sort((first, second) => second.runs - first.runs || first.domain.localeCompare(second.domain))
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** The moment a week before `now`: a feed is searched once a week at most. */
export const weekBefore = (now: Date): Date => new Date(now.getTime() - WEEK_MS)

/** What the store knows of an outlet's feed. */
export interface OutletFeed {
  /** The checks in a row that its feed missed; nothing for an outlet with no feed. */
  readonly failedChecks: number | null
  readonly missing: FeedMissing | null
  /** An admin, or 0.1.0's owner, chose the feed, so no search replaces it. */
  readonly byHand: boolean
  readonly searchedAt: Date | null
}

/** Whether a search may give the outlet a feed now: it has none, or one that does not answer, and a week has passed since the last search. */
export function isFeedSearchDue({ failedChecks, missing, byHand, searchedAt }: OutletFeed, now: Date): boolean {
  const needed = failedChecks === null ? missing !== FEED_MISSING.Removed : failedChecks > 0 && !byHand
  return needed && (searchedAt === null || searchedAt <= weekBefore(now))
}
