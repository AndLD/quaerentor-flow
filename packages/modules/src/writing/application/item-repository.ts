import type { Item } from '../domain/item.js'

/** The stories a bot took, kept by the writing module: the links and the events a new run must not take again. */
export interface ItemRepository {
  /** Keeps a run's stories, in order: a stage tried again keeps them once. */
  addRun(items: readonly Item[]): Promise<void>
  /** The stories this run took, in the order they were kept. */
  ofThisRun(): Promise<readonly Item[]>
  /** The links among `normalizedLinks` (each the form `normalizeLink` gives) of a story the bot took in another run. */
  storedLinks(normalizedLinks: readonly string[]): Promise<ReadonlySet<string>>
  /** The stories the bot took at `since` or later, oldest first: the recent stories that deduplication compares a new one against. */
  publishedSince(since: Date): Promise<readonly Item[]>
}
