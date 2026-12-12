import type { IncludedTopic } from './search-criteria.js'
import { termsOf } from './topic-terms.js'

/** The longest query the news search takes, in characters (Tavily's limit). */
export const MAX_SEARCH_QUERY_LENGTH = 400

/** One search of a run: a short query of the owner's and the placement whose search it is (issue I-9). */
export interface SearchQuery {
  readonly placement: IncludedTopic
  readonly query: string
  /** The terms an item of a source without a search must have one of (task 8.3): the placement's words and the query's own words. */
  readonly terms: readonly string[]
}

/** The searches of a run: every query of every placement, in the order of the criteria; each one is one search of each source. */
export function searchQueriesOf(include: readonly IncludedTopic[]): SearchQuery[] {
  return include.flatMap((placement) =>
    placement.queries.map((query) => ({ placement, query, terms: termsOf(placement, query, include) }))
  )
}
