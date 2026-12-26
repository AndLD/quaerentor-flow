import {
  isHidden,
  keptOf,
  type KeptSources,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type LibraryKind
} from '@quaerentor/kernel'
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

export { isHidden, keptOf, type KeptSources }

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
