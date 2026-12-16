import type { NewsCandidate } from '@quaerentor/kernel'
import type { TopicPlacement } from './topic-placement.js'

/** A candidate the selection kept: in scope, about one topic of the list, with its importance. */
export interface SelectedCandidate {
  readonly candidate: NewsCandidate
  readonly placement: TopicPlacement
  /** On the scale of `Importance`; higher is more important. */
  readonly importance: number
}
