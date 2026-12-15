import { API_KEY_PROVIDER, type BotConfiguration } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import type { UserKeys } from '../../accounts/index.js'
import { SourceKind, type SourceSettings } from '../domain/news-source.js'
import { RunSources } from './run-sources.js'
import { SearchFailed } from './search-failed.js'
import type { SearcherFactory } from './searcher-factory.js'

/** The sources of a run and the key of Tavily they use, which a failure's reason is cleaned of. */
export interface SourcesOfRun {
  readonly sources: RunSources
  readonly key: string | null
}

/** The token of `BotSources` among the providers. */
export const BOT_SOURCES = Symbol('BotSources')

/**
 * The enabled sources of a bot for one run, with the user's key of Tavily when one of them needs it: the search stage's, and the searches of
 * the fixed items that the writing stage fills (11.10). Throws `SearchFailed` when the key is missing.
 */
export class BotSources {
  constructor(
    private readonly keys: UserKeys,
    private readonly searchers: SearcherFactory,
    private readonly log: Logger
  ) {}

  async forRun(userId: string, sources: BotConfiguration['sources'], queries: number): Promise<SourcesOfRun> {
    const enabled = sources.sources.filter((source) => source.enabled) as SourceSettings[]
    let key: string | null = null
    if (enabled.some((source) => source.kind === SourceKind.Tavily)) {
      key = await this.keys.keyOf(userId, API_KEY_PROVIDER.Tavily)
      if (key === null) throw new SearchFailed("the bot's user has no key of Tavily")
    }
    const run = enabled.map((settings) => ({ settings, searcher: this.searchers.searcherOf(settings, key) }))
    return { sources: new RunSources(run, queries, sources.blocked, this.log), key }
  }

  /** The sources of a run for the searches of a bot's fixed items (11.10). */
  async searchOf(userId: string, sources: BotConfiguration['sources'], searches: number): Promise<RunSources> {
    return (await this.forRun(userId, sources, searches)).sources
  }
}
