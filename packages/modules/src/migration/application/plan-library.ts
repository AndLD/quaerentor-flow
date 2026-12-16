import { type BotConfiguration, SOURCE_KIND } from '@quaerentor/contracts'
import { FEED_STATE, isBlockedDomain, LIBRARY_KIND, LIBRARY_VISIBILITY, outletDomainOf } from '@quaerentor/kernel'
import { normalizedAddress } from '../../library/index.js'
import type { LegacyData, LegacyFeedState, LegacyOutlet } from '../domain/legacy-data.js'
import { stableId } from '../domain/stable-id.js'
import { keyOfAddress, type LibraryAddress, type LibraryEntryRow, type MigrationRows } from './migration-rows.js'

/** One outlet for each registrable domain, the most kept: 0.1.0 merges its own at every start, so there is one already in most stores. */
function outletsOf(data: LegacyData): LegacyOutlet[] {
  const byDomain = new Map<string, LegacyOutlet>()
  for (const outlet of data.outlets) {
    const domain = outletDomainOf(outlet.domain)
    const known = byDomain.get(domain)
    if (known === undefined || known.keptRuns < outlet.keptRuns) byDomain.set(domain, { ...outlet, domain })
  }
  return [...byDomain.values()]
}

/** The domains of the outlets that the owner switched off in 0.1.0, which the bot blocks (record 0003). */
export const switchedOffOutlets = (data: LegacyData): string[] =>
  outletsOf(data)
    .filter(({ state }) => state === 'off')
    .map(({ domain }) => domain)

/** The feeds of the bot's own list. */
const ownFeedsOf = ({ sources }: BotConfiguration): { readonly domain: string; readonly url: string }[] =>
  sources.sources.flatMap((source) => (source.kind === SOURCE_KIND.Rss ? source.feeds : []))

/** The outlets that the move takes: those in use, but for one that the bot blocks or never adds. */
function activeOutlets(data: LegacyData, { sources }: BotConfiguration): LegacyOutlet[] {
  const refused = [...sources.blocked, ...sources.outlets.neverAdd]
  return outletsOf(data).filter(({ domain, state }) => state === 'active' && !isBlockedDomain(domain, refused))
}

/** The feeds that the move takes, by the address the library keeps each under, with the name of its outlet; only HTTPS ones have one. */
function feedsOf(data: LegacyData, configuration: BotConfiguration): Map<string, string> {
  const named = [
    ...ownFeedsOf(configuration),
    ...activeOutlets(data, configuration).flatMap(({ domain, feedUrl }) =>
      feedUrl === undefined ? [] : [{ domain, url: feedUrl }]
    ),
    ...data.feedStates.map(({ url }) => ({ domain: outletDomainOf(URL.parse(url)?.hostname ?? url), url }))
  ]
  const feeds = new Map<string, string>()
  for (const { domain, url } of named) {
    const address = normalizedAddress(LIBRARY_KIND.Feed, url)
    if (address !== undefined && !feeds.has(address)) feeds.set(address, domain)
  }
  return feeds
}

/** The addresses of the library that the move writes to, of which it holds some already when another user added them. */
export const libraryAddressesOf = (data: LegacyData, configuration: BotConfiguration): LibraryAddress[] => [
  ...[...feedsOf(data, configuration).keys()].map((address) => ({ kind: LIBRARY_KIND.Feed, address })),
  ...activeOutlets(data, configuration).map(({ domain }) => ({ kind: LIBRARY_KIND.Outlet, address: domain }))
]

/** Whether the feed's last failure is later than its last answer. */
const isFailing = ({ answeredAt, failedAt }: LegacyFeedState): boolean =>
  failedAt !== undefined && (answeredAt === undefined || answeredAt < failedAt)

const latest = (...dates: (Date | undefined)[]): Date | null =>
  dates.reduce<Date | null>((last, date) => (date !== undefined && (last === null || date > last) ? date : last), null)

/**
 * The outlets and the feeds of 0.1.0 as entries of the shared library that the owner's bot uses (I-43): each feed with how it fared, each
 * outlet with its feed, its topics and in how many runs it was kept. A feed over HTTP is left out, as the service reads none, and its outlet
 * is searched again.
 */
export function planLibrary(
  data: LegacyData,
  configuration: BotConfiguration,
  context: {
    readonly owner: string
    readonly botId: string
    readonly at: Date
    /** The entries that the library holds already, by their addresses. */
    readonly known: ReadonlyMap<string, string>
    readonly runIds: ReadonlyMap<string, string>
  }
): Pick<MigrationRows, 'libraryEntries' | 'libraryUses'> & { readonly notes: readonly string[] } {
  const { owner, botId, at, known, runIds } = context
  const idOf = (of: LibraryAddress): string =>
    known.get(keyOfAddress(of)) ?? stableId(owner, 'library', keyOfAddress(of))
  const feedIdOf = (address: string): string => idOf({ kind: LIBRARY_KIND.Feed, address })
  const addressOf = (url: string): string | undefined => normalizedAddress(LIBRARY_KIND.Feed, url)
  const states = new Map(data.feedStates.map((state) => [addressOf(state.url), state]))
  const entry = {
    visibility: LIBRARY_VISIBILITY.Pending,
    addedBy: owner,
    feedState: null,
    failedChecks: 0,
    checkedAt: null,
    feedId: null,
    feedMissing: null,
    feedByHand: false,
    feedSearchedAt: null,
    updatedAt: at
  }
  const own = ownFeedsOf(configuration)
  const ownDomains = new Set(own.map(({ domain }) => outletDomainOf(domain)))

  const feeds = [...feedsOf(data, configuration)].map(([address, name]): LibraryEntryRow => {
    const state = states.get(address)
    return {
      ...entry,
      id: feedIdOf(address),
      kind: LIBRARY_KIND.Feed,
      address,
      name,
      feedState: FEED_STATE.Answering,
      failedChecks: state !== undefined && isFailing(state) ? 1 : 0,
      checkedAt: latest(state?.answeredAt, state?.failedAt),
      createdAt: at
    }
  })
  const outlets = activeOutlets(data, configuration)
  const outletRows = outlets.map((outlet): LibraryEntryRow => {
    const { domain, feedUrl, feedMissing, feedByHand, feedSearchedAt, addedAt } = outlet
    const feed = feedUrl === undefined ? undefined : addressOf(feedUrl)
    const isLost = feedUrl !== undefined && feed === undefined
    return {
      ...entry,
      id: idOf({ kind: LIBRARY_KIND.Outlet, address: domain }),
      kind: LIBRARY_KIND.Outlet,
      address: domain,
      name: domain,
      feedId: feed === undefined ? null : feedIdOf(feed),
      feedMissing: feedUrl === undefined ? (feedMissing ?? null) : null,
      feedByHand: feed !== undefined && feedByHand === true,
      feedSearchedAt: isLost ? null : (feedSearchedAt ?? null),
      createdAt: addedAt
    }
  })
  const use = { botId, found: false, keptRuns: 0, topics: [], foundByRun: null, feedLanguage: null }
  const wantsFeeds = configuration.sources.outlets.findFeeds
  const ownFeedIds = new Set(own.flatMap(({ url }) => addressOf(url) ?? []).map(feedIdOf))
  const http = [...own.map(({ url }) => url), ...outlets.flatMap(({ feedUrl }) => feedUrl ?? [])].filter(
    (url) => addressOf(url) === undefined
  )
  return {
    libraryEntries: [...feeds, ...outletRows],
    libraryUses: [
      ...[...ownFeedIds].map((entryId) => ({ ...use, entryId, createdAt: at })),
      ...outlets.map(({ domain, addedByHand, keptRuns, topics, addedByRun, addedAt }) => ({
        ...use,
        entryId: idOf({ kind: LIBRARY_KIND.Outlet, address: domain }),
        found: addedByHand !== true,
        keptRuns,
        topics,
        foundByRun: (addedByRun === undefined ? undefined : runIds.get(addedByRun)) ?? null,
        feedLanguage: wantsFeeds && !ownDomains.has(domain) ? configuration.language : null,
        createdAt: addedAt
      }))
    ],
    notes:
      http.length === 0
        ? []
        : [
            `the service reads a feed over HTTPS only, so these are not moved, and it searches the outlets for another: ${[...new Set(http)].join(', ')}`
          ]
  }
}
