import { LIBRARY_KIND, LIBRARY_VISIBILITY, type LibraryKind, outletDomainOf } from '@quaerentor/kernel'
import type { LibraryEntry } from '../domain/library-entry.js'
import type { BotEntry, LibraryRepository } from './library-repository.js'

/** The token of `PublicSources` among the providers. */
export const PUBLIC_SOURCES = Symbol('PublicSources')

/** A source of a bot that its public page shows: all that anyone is told of it (task 25.1, I-201). */
export interface PublicSource {
  readonly kind: LibraryKind
  readonly address: string
  /** The approved name; the address's own site for a source that no admin approved, since another person typed that name (I-201). */
  readonly name: string
  /** A site that the bot's runs found, not one its user chose: the copy keeps it so, for the limit of found sites and for leaving out media from Russia. */
  readonly found: boolean
}

/** Whether the bot's user keeps the use from the public: the mark of this bot, or an entry that is private itself (I-197). */
const isKept = ({ entry: { visibility }, private: marked }: BotEntry): boolean =>
  marked || visibility === LIBRARY_VISIBILITY.Private

/** What the bot's user keeps from the public, by address: private wins over any other use of the same address, and over a site that the runs found on the site of a private feed. */
export interface KeptSources {
  readonly feeds: ReadonlySet<string>
  readonly sites: ReadonlySet<string>
  /** The registrable domains of the private feeds: the runs may find the site of a feed that its user keeps private, and that site is kept with it. */
  readonly feedSites: ReadonlySet<string>
}

export function keptOf(uses: readonly BotEntry[]): KeptSources {
  const kept = uses.filter(isKept)
  const isFeed = ({ entry }: BotEntry): boolean => entry.kind === LIBRARY_KIND.Feed
  return {
    feeds: new Set(kept.filter(isFeed).map(({ entry }) => entry.address)),
    sites: new Set(kept.filter((use) => !isFeed(use)).map(({ entry }) => entry.address)),
    feedSites: new Set(
      kept.filter(isFeed).flatMap(({ entry }) => {
        const host = URL.parse(entry.address)?.hostname
        return host === undefined ? [] : [outletDomainOf(host)]
      })
    )
  }
}

/** Whether a use is kept from the public, by its own mark or by a use of the same address that is kept (I-201), the page, the snapshot, the copy and the cabinet reading the same. */
export function isHidden(use: BotEntry, kept: KeptSources): boolean {
  const { entry, found } = use
  if (isKept(use)) return true
  if (entry.kind === LIBRARY_KIND.Feed) return kept.feeds.has(entry.address)
  return kept.sites.has(entry.address) || (found && kept.feedSites.has(outletDomainOf(entry.address)))
}

/** The site of an unapproved source, named by its address alone: its host for a feed, the domain itself for a site. */
const siteNameOf = (kind: LibraryKind, address: string): string =>
  kind === LIBRARY_KIND.Feed ? (URL.parse(address)?.hostname ?? address) : address

/**
 * The name of an entry as a user is told it: the name as it was approved, or one that the user typed themselves; for any other, whoever typed it, the site
 * of its address (I-201).
 */
export const shownNameOf = (entry: LibraryEntry, userId: string): string =>
  entry.visibility === LIBRARY_VISIBILITY.Approved || entry.addedBy === userId
    ? entry.name
    : siteNameOf(entry.kind, entry.address)

const publicOf = ({ entry, found }: BotEntry): PublicSource => ({
  kind: entry.kind,
  address: entry.address,
  name: entry.visibility === LIBRARY_VISIBILITY.Approved ? entry.name : siteNameOf(entry.kind, entry.address),
  found
})

/**
 * The sources of a bot that its public page shows, that a snapshot holds and that a copy takes (I-201): every source of the bot's set but one that its user marked
 * private on this bot (I-197) or that is a private entry. The approval of an admin says only that the entry joins the library of sources, so a source
 * that is approved, waiting for the review or rejected is shown alike, chosen by hand or found by the runs, and a feed that stopped answering too.
 * What is told of a source that no admin approved is its address: the name was typed by the user who added the entry, who may not be this bot's.
 */
export class PublicSources {
  constructor(private readonly repository: Pick<LibraryRepository, 'usesOf'>) {}

  async of(botId: string): Promise<PublicSource[]> {
    const uses = await this.repository.usesOf(botId)
    const kept = keptOf(uses)
    return uses.filter((use) => !isHidden(use, kept)).map(publicOf)
  }

  /**
   * The addresses of the bot's feeds that its user keeps from the public (I-197): the use is marked, or the entry is private itself. The snapshot
   * leaves each out of the bot's sources, and counts none; a feed that no entry holds is not among them, since nothing marks it.
   */
  async privateFeedsOf(botId: string): Promise<Set<string>> {
    return new Set(keptOf(await this.repository.usesOf(botId)).feeds)
  }
}
