import type { NewsItem } from '../domain/news-item.js'

/** The stories a bot took, kept by the writing module: the links and the events a new run must not take again. */
export interface NewsItemRepository {
  /** Keeps a run's stories, in order: a stage tried again keeps them once. */
  addRun(items: readonly NewsItem[]): Promise<void>
  /** The links among `normalizedLinks` (each the form `normalizeLink` gives) of a story the bot took in another run. */
  storedLinks(normalizedLinks: readonly string[]): Promise<ReadonlySet<string>>
  /** The stories the bot took at `since` or later, oldest first: the recent stories that deduplication compares a new one against. */
  publishedSince(since: Date): Promise<readonly NewsItem[]>
}
