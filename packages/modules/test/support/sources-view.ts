import type { PublicSource } from '../../src/library/index.js'
import type { SourcesView } from '../../src/bots-library/application/snapshot-content.js'

/** What the library says of a bot's sources, for a test: the sources it shows and the feeds that are private. */
export const viewOf = (shown: readonly PublicSource[] = [], privateFeeds: readonly string[] = []): SourcesView => ({
  shown,
  privateFeeds: new Set(privateFeeds)
})

/** A stand-in for the library's public sources that knows no private feed. */
export const fakeSources = (
  shown: readonly PublicSource[] = []
): {
  of: () => Promise<PublicSource[]>
  privateFeedsOf: () => Promise<Set<string>>
} => ({ of: () => Promise.resolve([...shown]), privateFeedsOf: () => Promise.resolve(new Set()) })
