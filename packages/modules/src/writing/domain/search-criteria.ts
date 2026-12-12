import type { FilledFixedItem } from './fixed-item.js'
import type { Topic } from './topic.js'
import { placementKeyOf, type TopicPlacement } from './topic-placement.js'

/** One topic to include (or one part, for a topic shown in parts): the words the selection judges by, the short queries the search sends. */
export interface IncludedTopic extends TopicPlacement {
  readonly words: readonly string[]
  /** A few words about one subject each, every one a search of each source (issue I-9); the words are never sent to the search. */
  readonly queries: readonly string[]
}

/** A group of words that exclude an item about them, even when it matches a topic. */
export interface ExcludedGroup {
  readonly group: string
  readonly words: readonly string[]
}

/** The search criteria the owner edits: the geographic scope, the topics to include and the words that exclude an item. */
export interface SearchCriteria {
  readonly scope: string
  readonly include: readonly IncludedTopic[]
  readonly exclude: readonly ExcludedGroup[]
}

/**
 * The places where the criteria and the topic list disagree: the topics to include are the same groups as the topic list, so every topic
 * (every part of a topic shown in parts) has its words once, and the criteria name no other. Empty when they agree.
 */
export function criteriaMismatches(criteria: SearchCriteria, topics: readonly Topic[]): string[] {
  const expected = topics.flatMap((topic) =>
    topic.parts.length === 0
      ? [placementKeyOf({ topicId: topic.id })]
      : topic.parts.map((part) => placementKeyOf({ topicId: topic.id, partId: part.id }))
  )
  const named = criteria.include.map(placementKeyOf)
  return [
    ...expected.filter((key) => !named.includes(key)).map((key) => `the topic "${key}" has no words to include`),
    ...named.filter((key) => !expected.includes(key)).map((key) => `"${key}" is not a topic of the topic list`),
    ...named
      .filter((key, index) => named.indexOf(key) !== index)
      .map((key) => `the topic "${key}" has its words more than once`)
  ]
}

const FIXED_ITEM_GROUP_PREFIX = 'fixed:'

/** The name of the excluding group of a fixed item's subject. */
export function fixedItemGroupOf(itemId: string): string {
  return `${FIXED_ITEM_GROUP_PREFIX}${itemId}`
}

/** Whether an excluding group is that of a fixed item's subject, and not one of the owner's criteria. */
export function isFixedItemGroup(group: string): boolean {
  return group.startsWith(FIXED_ITEM_GROUP_PREFIX)
}

/**
 * The criteria with the subject of each filled fixed item as one more excluding group (task 8.6), so that the selection drops a news item
 * that tells what a fixed item of the post shows; an item left out of the run excludes nothing.
 */
export function withFixedItemSubjects(criteria: SearchCriteria, filled: readonly FilledFixedItem[]): SearchCriteria {
  if (filled.length === 0) {
    return criteria
  }
  return {
    ...criteria,
    exclude: [...criteria.exclude, ...filled.map((item) => ({ group: fixedItemGroupOf(item.id), words: item.subject }))]
  }
}
