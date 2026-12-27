import { type BotConfiguration, LIBRARY_KIND, SOURCE_KIND } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import type { BotCopies } from '../../bots/index.js'
import { normalizedAddress } from '../domain/library-entry.js'
import type { LibraryRepository } from './library-repository.js'

/** What a copy of a bot takes of the library: its original's set of entries (I-60). */
export class LibraryCopies implements BotCopies {
  constructor(
    private readonly repository: LibraryRepository,
    private readonly clock: Clock
  ) {}

  copy(fromBotId: string, toBotId: string): Promise<void> {
    return this.repository.copyUses(fromBotId, toBotId, this.clock.now())
  }

  async withoutPrivate(fromBotId: string, configuration: BotConfiguration): Promise<BotConfiguration> {
    const withheld = new Set(
      (await this.repository.usesOf(fromBotId))
        .filter(({ entry, private: isPrivate }) => isPrivate && entry.kind === LIBRARY_KIND.Feed)
        .map(({ entry }) => entry.address)
    )
    if (withheld.size === 0) return configuration
    const kept = (url: string): boolean => !withheld.has(normalizedAddress(LIBRARY_KIND.Feed, url) ?? url)
    return {
      ...configuration,
      sources: {
        ...configuration.sources,
        sources: configuration.sources.sources.map((source) =>
          source.kind === SOURCE_KIND.Rss ? { ...source, feeds: source.feeds.filter(({ url }) => kept(url)) } : source
        )
      }
    }
  }
}
