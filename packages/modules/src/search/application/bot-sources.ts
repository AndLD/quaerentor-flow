import { API_KEY_PROVIDER, type BotConfiguration } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import type { OpenedKey, UserKeys } from '../../accounts/index.js'
import { ActiveOutlets, type OutletsOfBots } from './active-outlets.js'
import { SourceKind, type SourceSettings } from '../domain/source-settings.js'
import { RunSources } from './run-sources.js'
import { SearchFailed } from './search-failed.js'
import type { SearcherFactory } from './searcher-factory.js'

/** The sources of a run and the key of Tavily they use, which a failure's reason is cleaned of. */
export interface SourcesOfRun {
  readonly sources: RunSources
  readonly key: string | null
}

/** The bot a run is of, and its user. */
export interface BotOfRun {
  readonly userId: string
  readonly botId: string
}

/** The token of `BotSources` among the providers. */
export const BOT_SOURCES = Symbol('BotSources')

/**
 * The enabled sources of a bot for one run, with the outlets its runs found (I-43) and the user's key of Tavily when one of them needs it: the search stage's, and the searches of
 * the fixed items that the writing stage fills (11.10). Throws `SearchFailed` when the key is missing.
 */
export class BotSources {
  constructor(
    private readonly keys: UserKeys,
    private readonly searchers: SearcherFactory,
    private readonly outlets: OutletsOfBots,
    private readonly log: Logger
  ) {}

  async forRun(
    { userId, botId }: BotOfRun,
    sources: BotConfiguration['sources'],
    queries: number
  ): Promise<SourcesOfRun> {
    const enabled = sources.sources.filter((source) => source.enabled) as SourceSettings[]
    let opened: OpenedKey | null = null
    if (enabled.some((source) => source.kind === SourceKind.Tavily)) {
      opened = await this.keys.open(userId, API_KEY_PROVIDER.Tavily)
      if (opened === null) throw new SearchFailed("the bot's user has no key of Tavily")
    }
    const key = opened?.key ?? null
    const outlets = new ActiveOutlets(this.outlets, botId, sources.blocked, this.log)
    const run = enabled.map((settings) => ({
      settings,
      searcher: this.searchers.searcherOf(settings, key, outlets, opened?.found)
    }))
    return { sources: new RunSources(run, queries, sources.blocked, this.log), key }
  }

  /** The sources of a run for the searches of a bot's fixed items (11.10). */
  async searchOf(bot: BotOfRun, sources: BotConfiguration['sources'], searches: number): Promise<RunSources> {
    return (await this.forRun(bot, sources, searches)).sources
  }
}
