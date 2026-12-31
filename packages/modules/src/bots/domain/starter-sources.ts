import { botSourcesSchema, type BotSources, SOURCE_KIND, type Source } from '@quaerentor/contracts'
import { LIBRARY_KIND, type LibraryKind } from '@quaerentor/kernel'
import { FEED_SOURCE_CANDIDATES, freeFeedSourceId } from '../../search/domain/source-settings.js'

/** An entry of a starter set that a new bot may be given (28.9). */
export interface StarterEntry {
  readonly id: string
  readonly kind: LibraryKind
  readonly address: string
}

/** What a new bot is given by its starter set: its feeds, which stand in its configuration, and the entries whose use is written for it (a feed's too). */
export interface StarterGift {
  readonly sources: BotSources
  /** The entries to put in the bot's set of the library, each once, marked as given at the start. */
  readonly entries: readonly string[]
}

const NOTHING_GIVEN = (sources: BotSources): StarterGift => ({ sources, entries: [] })

/** The host of a feed's address without `www.`, by which a bot's feeds are told apart; nothing when it cannot be read. */
const siteOf = (address: string): string | undefined => {
  const host = URL.parse(address)
    ?.hostname.toLowerCase()
    .replace(/^www\./, '')
  return host !== undefined && botSourcesSchema.safeParse({ sources: [], blocked: [host] }).success ? host : undefined
}

/**
 * The sources of a new bot with its starter set given (28.9). A feed is saved in a source of feeds of the bot, switched on, one feed a site (the first of a site
 * stays, as the set orders them); a site (a domain or an outlet) stands in the bot's set of the library. Each entry once. A set that holds nothing leaves the
 * bot's sources as they were.
 */
export function withStarterSet(sources: BotSources, set: readonly StarterEntry[]): StarterGift {
  const feeds: { domain: string; url: string }[] = []
  const entries: string[] = []
  for (const { id, kind, address } of set) {
    if (entries.includes(id)) continue
    if (kind !== LIBRARY_KIND.Feed) {
      entries.push(id)
      continue
    }
    const domain = siteOf(address)
    if (domain === undefined || feeds.some((feed) => feed.domain === domain)) continue
    feeds.push({ domain, url: address })
    entries.push(id)
  }
  if (entries.length === 0) return NOTHING_GIVEN(sources)
  if (feeds.length === 0) return { sources, entries }
  const rss: Source = {
    id: freeFeedSourceId(sources.sources.map(({ id }) => id)),
    kind: SOURCE_KIND.Rss,
    enabled: true,
    maxCandidates: FEED_SOURCE_CANDIDATES,
    feeds
  }
  return { sources: { ...sources, sources: [...sources.sources, rss] }, entries }
}
