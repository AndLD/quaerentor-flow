import type { SelectedCandidate } from './selected-candidate.js'

/**
 * The one candidate that stands for an event that several candidates report (design record 0001): the most important, and of equal
 * importance the earliest published.
 */
export function storyItemOf(event: readonly [SelectedCandidate, ...SelectedCandidate[]]): SelectedCandidate {
  return event.reduce((best, next) =>
    next.importance > best.importance ||
    (next.importance === best.importance && next.candidate.publishedAt.getTime() < best.candidate.publishedAt.getTime())
      ? next
      : best
  )
}
