import type { FoundItems } from '@quaerentor/kernel'
import type { TimeWindow } from '@quaerentor/kernel'

/** The search of one source of the search (task 8.1: a run asks every enabled source). */
export interface ItemSearcher {
  /**
   * The items that match `query` and were published inside `window` (from inclusive, to exclusive), newest order not guaranteed.
   * `terms` are the words an item must have one of for a source that cannot search and matches words instead (the outlets' feeds, task
   * 8.3); a source that searches ignores them. Throws `SearchFailed` when the search cannot answer.
   */
  search(query: string, window: TimeWindow, terms: readonly string[]): Promise<FoundItems[]>
}
