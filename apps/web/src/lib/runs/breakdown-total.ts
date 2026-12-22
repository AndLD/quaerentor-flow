import type { TopicBreakdown } from '@quaerentor/contracts'

/** The figures of a breakdown: its counts and what they are split by. A topic's are these, and so is the total of the run's topics. */
export type BreakdownFigures = Omit<TopicBreakdown, 'topicId' | 'partId' | 'name'>

type Count = 'found' | 'sameLinks' | 'outOfScope' | 'excluded' | 'unjudged' | 'kept' | 'sameEvents' | 'taken'

function addTo<Key extends string | undefined>(sums: Map<Key, number>, key: Key, count: number): void {
  sums.set(key, (sums.get(key) ?? 0) + count)
}

/**
 * The run as a whole: every count added up over the rows of the breakdown. A row is one topic or one part of a topic, and the run files each
 * candidate under exactly one row, so no candidate is counted twice; the groups and the sources are added by name, in the order they first appear.
 * (A candidate that two sources found counts for both of them, as in a row.)
 */
export function totalOf(topics: readonly TopicBreakdown[]): BreakdownFigures {
  const groups = new Map<string | undefined, number>()
  const sources = new Map<string, number>()
  for (const topic of topics) {
    for (const { group, count } of topic.byGroup) addTo(groups, group, count)
    for (const { source, count } of topic.bySource) addTo(sources, source, count)
  }
  const sum = (count: Count): number => topics.reduce((total, topic) => total + topic[count], 0)
  return {
    found: sum('found'),
    sameLinks: sum('sameLinks'),
    outOfScope: sum('outOfScope'),
    excluded: sum('excluded'),
    unjudged: sum('unjudged'),
    kept: sum('kept'),
    sameEvents: sum('sameEvents'),
    taken: sum('taken'),
    byGroup: [...groups].map(([group, count]) => (group === undefined ? { count } : { group, count })),
    bySource: [...sources].map(([source, count]) => ({ source, count }))
  }
}
