import {
  API_KEY_PROVIDER,
  type BotConfiguration,
  type BotLanguage,
  WIDER_SOURCE_ID,
  withSearchBudgetOf
} from '@quaerentor/contracts'
import { type Logger, OWN_FAULT, type OwnFault, RUN_TRIGGER, type RunTrigger } from '@quaerentor/kernel'
import type { KeyOfRun, RunKeys } from '../../service-keys/index.js'
import { ActiveOutlets, type OutletsOfBots } from './active-outlets.js'
import { feedSourceIdOf, foundFeedsSourceOf, SourceKind, type SourceSettings } from '../domain/source-settings.js'
import { TEST_LOOK_BACK_HOURS, TEST_SEARCHES_PER_RUN } from '../../runs/index.js'
import { RunSources } from './run-sources.js'
import { RussiaRule } from '../domain/russia-rule.js'
import { SearchFailed } from './search-failed.js'
import type { SearcherFactory } from './searcher-factory.js'

/** The sources of a run and the key of Tavily they use, which a failure's reason is cleaned of. */
export interface SourcesOfRun {
  readonly sources: RunSources
  readonly key: string | null
  /** A failure's reason with whose key failed, when it was a bot's own key of Tavily (I-188); any other reason stays as it is. */
  readonly named: (reason: string, sourceId?: string) => string
  /** What the provider found of the user's own key of Tavily in this run, when it refused it (task 18.3). */
  readonly fault: () => OwnFault | undefined
}

/** The bot a run is of, and its user. */
export interface BotOfRun {
  readonly userId: string
  readonly botId: string
  /** The run's, which says whose keys it spends */
  readonly trigger: RunTrigger
  /** Set for a test run that searches the web too (task 21.8): the language its results are to be in. */
  readonly wider?: BotLanguage | undefined
  /** Set for a test run that was counted as a wider run (I-141): without it, a test run asks Tavily nothing. */
  readonly web?: boolean
}

/** The web search that a wider test run adds, as a new source of Tavily is made: one search a run, preferring the bot's language. */
const widerSourceOf = (language: BotLanguage): SourceSettings => ({
  id: WIDER_SOURCE_ID,
  kind: SourceKind.Tavily,
  enabled: true,
  maxCandidates: 30,
  searchesPerRun: 1,
  domains: [],
  language: { code: language, strict: false }
})

/** The token of `BotSources` among the providers. */
export const BOT_SOURCES = Symbol('BotSources')

/**
 * The enabled sources of a bot for one run, with the outlets its runs found (I-43) and the key of Tavily when one of them needs it: the
 * search stage's, and the searches of the fixed items that the writing stage fills (11.10). The key is the user's own; a test run takes the
 * service's (record 0013), and goes without Tavily when it was not counted as a wider run or the service has no key with room. Throws
 * `SearchFailed` when the user has no key.
 */
export class BotSources {
  constructor(
    private readonly keys: Pick<RunKeys, 'open'>,
    private readonly searchers: SearcherFactory,
    private readonly outlets: OutletsOfBots,
    private readonly log: Logger
  ) {}

  async forRun(bot: BotOfRun, sources: BotConfiguration['sources'], queries: number): Promise<SourcesOfRun> {
    // The bot's own sources that search have the budget that a bot saved now would give them for the searches of this run, so that a bot stored before (I-256) with the
    // budget of a new one searches as the others do. A budget that a user set is never lowered; the feeds are read as they are stored, and the wider run's source below is
    // added as it is
    let enabled = sources.sources
      .map((source) => (source.kind === SourceKind.Rss ? source : withSearchBudgetOf(source, queries)))
      .filter((source) => source.enabled) as SourceSettings[]
    // A test run spends the service's key only as a wider run, the bot's own sources of Tavily included (I-141)
    const webless = bot.trigger === RUN_TRIGGER.Test && bot.web !== true
    if (webless) enabled = enabled.filter((source) => source.kind !== SourceKind.Tavily)
    // Never the bot's own setting, so that no other run of it searches the web on the service's key
    if (
      bot.trigger === RUN_TRIGGER.Test &&
      !webless &&
      bot.wider !== undefined &&
      !enabled.some((source) => source.kind === SourceKind.Tavily)
    ) {
      enabled = [...enabled, widerSourceOf(bot.wider)]
    }
    let opened: KeyOfRun | null = null
    if (enabled.some((source) => source.kind === SourceKind.Tavily)) {
      opened = await this.keys.open(bot, API_KEY_PROVIDER.Tavily)
      if (opened === null && bot.trigger !== RUN_TRIGGER.Test)
        throw new SearchFailed("the bot's user has no key of Tavily", undefined, OWN_FAULT.NoKey)
      if (opened === null) enabled = enabled.filter((source) => source.kind !== SourceKind.Tavily)
    }
    const key = opened?.key ?? null
    const tavilySources = new Set(enabled.filter((source) => source.kind === SourceKind.Tavily).map(({ id }) => id))
    // The feeds of the bot's configuration are the user's own word, so the option to leave out the media of Russia spares them (I-94)
    const feeds = sources.sources.flatMap((source) => (source.kind === SourceKind.Rss ? source.feeds : []))
    const ownFeeds = feeds.map(({ domain }) => feedSourceIdOf(domain))
    const sparing = new RussiaRule(
      sources.leaveOutRussia,
      feeds.map(({ domain }) => domain),
      ownFeeds
    )
    const outlets = new ActiveOutlets(this.outlets, bot.botId, sources.blocked, this.log, sparing)
    const russia = sources.leaveOutRussia
      ? new RussiaRule(true, [...feeds.map(({ domain }) => domain), ...(await outlets.chosenByHand())], ownFeeds)
      : RussiaRule.off()
    // A bot with no source of feeds reads the feeds of the sites its runs found all the same (I-239); a source that its user switched off stays off, and the found feeds with it
    if (!sources.sources.some((source) => source.kind === SourceKind.Rss) && (await outlets.feeds([])).length > 0) {
      enabled = [...enabled, foundFeedsSourceOf(sources.sources)]
    }
    const run = enabled.map((settings) => ({
      settings,
      searcher: this.searchers.searcherOf(settings, key, outlets, opened?.found, opened?.fetch)
    }))
    const again =
      bot.trigger === RUN_TRIGGER.Test
        ? { passes: TEST_LOOK_BACK_HOURS.length, most: TEST_SEARCHES_PER_RUN }
        : undefined
    return {
      sources: new RunSources(run, queries, sources.blocked, this.log, again, russia),
      key,
      // Only a source of Tavily failed by the key; a feed that failed says what it says
      named: (reason, sourceId) =>
        opened?.named !== undefined && (sourceId === undefined || tavilySources.has(sourceId))
          ? opened.named(reason)
          : reason,
      fault: () => opened?.fault?.()
    }
  }

  /** The sources of a run for the searches of a bot's fixed items (11.10). */
  async searchOf(bot: BotOfRun, sources: BotConfiguration['sources'], searches: number): Promise<RunSources> {
    return (await this.forRun(bot, sources, searches)).sources
  }
}
