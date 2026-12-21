import type { FilledFixedItem, FixedItemFailure } from '../../domain/fixed-item.js'

/** What a run made of one fixed item: the item filled, or the item left out with its reason. */
export type FixedItemOutcome = { readonly filled: FilledFixedItem } | { readonly failed: FixedItemFailure }

/** The id of the item an outcome is of. */
export const itemIdOf = (outcome: FixedItemOutcome): string =>
  'filled' in outcome ? outcome.filled.id : outcome.failed.itemId

/**
 * What a run made of each of its fixed items, kept so that a later try of the writing stage does not send an item's data requests again
 * (the product sends them once per item and run).
 */
export interface FixedItemRecords {
  /** The outcomes recorded for a run, by the id of their item. */
  ofRun(runId: string): Promise<ReadonlyMap<string, FixedItemOutcome>>
  /** Forgets what a run made of its items, so that they are filled again. */
  clear(runId: string): Promise<void>
  /** Records the outcome of one item of a run; an item already recorded keeps its first record. */
  save(run: { readonly runId: string; readonly botId: string }, outcome: FixedItemOutcome): Promise<void>
}
