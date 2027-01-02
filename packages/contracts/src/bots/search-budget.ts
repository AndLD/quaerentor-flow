import type { BotConfiguration } from './bot-configuration.js'
import { FIXED_ITEM_KIND, SOURCE_KIND } from './configuration-terms.js'
import type { Source } from './sources-schema.js'

// The budget of a source that searches (I-256): the one rule of how many searches a run may ask of it. A source that a bot gets at its start has the budget of
// one search (`FIRST_SEARCH_BUDGET`), which is right for a bot with no queries yet; a run whose queries are more than the budget leaves the source out, so the
// budget grows with the queries wherever a bot is made or saved, and where a run reads a source that was stored before that.

/** The candidates a run takes for each query of a source: what the bot's sources have when their budget grows with the queries. */
export const CANDIDATES_PER_QUERY = 20

/** The most candidates a source gives a run whatever the queries: the model's selection request stays within its free tier. */
export const MAX_CANDIDATES = 240

/** The parts of a configuration that say how many searches a run makes. */
export type SearchPlan = Pick<BotConfiguration, 'include' | 'topics'>

/**
 * How many searches one run asks of a source at most. The search stage makes one search of each query of the criteria, and the writing stage one of each fixed item
 * that is filled from a search; each has the sources of its own, so what a source must afford is the larger of the two.
 */
export function searchesOfPlan({ include, topics }: SearchPlan): number {
  const ofCriteria = include.reduce((sum, { queries }) => sum + queries.length, 0)
  const ofFixedItems = topics
    .flatMap(({ fixedItems }) => fixedItems)
    .filter(({ kind }) => kind === FIXED_ITEM_KIND.Search).length
  return Math.max(ofCriteria, ofFixedItems)
}

/**
 * A source with the budget for `searches` searches a run, and the candidates that give each query a fair share. Neither ever goes down: a number that a user set
 * stays, and a source of feeds, which does not search, has no budget.
 */
export function withSearchBudgetOf(source: Source, searches: number): Source {
  const maxCandidates = Math.max(source.maxCandidates, Math.min(MAX_CANDIDATES, searches * CANDIDATES_PER_QUERY))
  return source.kind === SOURCE_KIND.Rss
    ? { ...source, maxCandidates }
    : { ...source, maxCandidates, searchesPerRun: Math.max(source.searchesPerRun, searches) }
}

/** The sources with the budget of `searches` searches a run each. */
export const withSearchBudgets = (sources: readonly Source[], searches: number): Source[] =>
  sources.map((source) => withSearchBudgetOf(source, searches))

/** The configuration with the budget of its sources for the searches of its own run: what every bot that is made or saved has. */
export const withSearchBudgetsOf = (configuration: BotConfiguration): BotConfiguration => ({
  ...configuration,
  sources: {
    ...configuration.sources,
    sources: withSearchBudgets(configuration.sources.sources, searchesOfPlan(configuration))
  }
})
