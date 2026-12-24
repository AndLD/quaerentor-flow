import type { LibraryKind } from '@quaerentor/kernel'
import { isSuggested } from '../domain/library-entry.js'
import type { LibraryRepository } from './library-repository.js'

/** The token of `PublicSources` among the providers. */
export const PUBLIC_SOURCES = Symbol('PublicSources')

/** A source of a bot that the library suggests to every bot: all that anyone is told of it (task 25.1). */
export interface PublicSource {
  readonly kind: LibraryKind
  readonly address: string
  readonly name: string
}

/**
 * The sources of a bot that its public page may show: those of the bot's set that the library itself suggests to every bot (approved, or
 * pending and used by several bots; never a private or a rejected one, nor a feed that stopped answering), and no site that its runs found.
 * A source a user keeps private, or no one has reviewed, is never among them.
 */
export class PublicSources {
  constructor(private readonly repository: Pick<LibraryRepository, 'usesOf'>) {}

  async of(botId: string): Promise<PublicSource[]> {
    const uses = await this.repository.usesOf(botId)
    return uses
      .filter(({ entry, found }) => !found && isSuggested(entry))
      .map(({ entry }) => ({ kind: entry.kind, address: entry.address, name: entry.name }))
  }
}
