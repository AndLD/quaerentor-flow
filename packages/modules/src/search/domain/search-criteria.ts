import type { TopicPlacement } from './topic-placement.js'

/** One topic to include (or one part, for a topic shown in parts): the words the selection judges by, the short queries the search sends. */
export interface IncludedTopic extends TopicPlacement {
  readonly words: readonly string[]
  /** A few words about one subject each, every one a search of each source (issue I-9); the words are never sent to the search. */
  readonly queries: readonly string[]
}
