import { outletDomainOf } from './domain-names.js'
import { LIBRARY_KIND, LIBRARY_VISIBILITY, type LibraryKind, type LibraryVisibility } from './library-terms.js'

// **The one rule of what a bot's user keeps from the public** (I-197, I-201, I-210): the public page, the snapshot, the copy and the cabinet read it from here, and
// so does the writing of a mark, which takes what is private out of the snapshot that waits for a review. It is pure, and works on what it needs of a use.

/** A use of an entry of the library by a bot, as much of it as the rule reads. */
export interface SourceUse {
  readonly entry: { readonly kind: LibraryKind; readonly address: string; readonly visibility: LibraryVisibility }
  /** A site that the bot's runs found, not one its user chose. */
  readonly found: boolean
  /** The bot's user keeps the use from the public; an entry that is private itself is kept so as well. */
  readonly private: boolean
}

/** Whether the bot's user keeps the use from the public: the mark of this bot, or an entry that is private itself (I-197). */
const isKept = ({ entry: { visibility }, private: marked }: SourceUse): boolean =>
  marked || visibility === LIBRARY_VISIBILITY.Private

/** What the bot's user keeps from the public, by address: private wins over any other use of the same address, and over a site that the runs found on the site of a private feed. */
export interface KeptSources {
  readonly feeds: ReadonlySet<string>
  readonly sites: ReadonlySet<string>
  /** The registrable domains of the private feeds: the runs may find the site of a feed that its user keeps private, and that site is kept with it. */
  readonly feedSites: ReadonlySet<string>
}

export function keptOf(uses: readonly SourceUse[]): KeptSources {
  const kept = uses.filter(isKept)
  const isFeed = ({ entry }: SourceUse): boolean => entry.kind === LIBRARY_KIND.Feed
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
export function isHidden(use: SourceUse, kept: KeptSources): boolean {
  const { entry, found } = use
  if (isKept(use)) return true
  if (entry.kind === LIBRARY_KIND.Feed) return kept.feeds.has(entry.address)
  return kept.sites.has(entry.address) || (found && kept.feedSites.has(outletDomainOf(entry.address)))
}
