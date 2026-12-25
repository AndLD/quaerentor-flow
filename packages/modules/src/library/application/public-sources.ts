import { FEED_STATE, LIBRARY_KIND, LIBRARY_VISIBILITY, type LibraryKind } from '@quaerentor/kernel'
import type { BotEntry, LibraryRepository } from './library-repository.js'

/** The token of `PublicSources` among the providers. */
export const PUBLIC_SOURCES = Symbol('PublicSources')

/** A source of a bot that the library suggests to every bot: all that anyone is told of it (task 25.1). */
export interface PublicSource {
  readonly kind: LibraryKind
  readonly address: string
  readonly name: string
}

const isShown = ({ entry: { visibility, feedState }, found, private: isPrivate }: BotEntry): boolean =>
  !found && !isPrivate && visibility === LIBRARY_VISIBILITY.Approved && feedState !== FEED_STATE.Dead

/**
 * The sources of a bot that its public page may show: those of the bot's set that an admin approved, and no feed that stopped answering nor
 * site that its runs found. A source that is private, rejected or not reviewed yet is never among them, even where the library suggests it
 * to other bots by the count of the bots that use it: that count says nothing of who the bots belong to. A source that the bot's user marked
 * private (I-197) is not among them either, though the library shows its entry to everyone: the mark hides only that this bot uses it.
 */
export class PublicSources {
  constructor(private readonly repository: Pick<LibraryRepository, 'usesOf'>) {}

  async of(botId: string): Promise<PublicSource[]> {
    const uses = await this.repository.usesOf(botId)
    return uses.filter(isShown).map(({ entry }) => ({ kind: entry.kind, address: entry.address, name: entry.name }))
  }

  /**
   * The addresses of the bot's feeds that its user keeps from the public (I-197): the use is marked, or the entry is private itself. The snapshot
   * leaves each out of the bot's sources, and counts none; a feed that no entry holds is not among them, since nothing marks it.
   */
  async privateFeedsOf(botId: string): Promise<Set<string>> {
    const uses = await this.repository.usesOf(botId)
    return new Set(
      uses
        .filter(
          ({ entry, private: marked }) =>
            entry.kind === LIBRARY_KIND.Feed && (marked || entry.visibility === LIBRARY_VISIBILITY.Private)
        )
        .map(({ entry }) => entry.address)
    )
  }
}
