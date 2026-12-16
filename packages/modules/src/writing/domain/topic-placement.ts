import { DomainRuleViolation } from '@quaerentor/kernel'
import type { Topic, TopicPart } from './topic.js'

/** Where a news item sits in the topic list: exactly one topic, and one of its parts when the topic has parts. */
export interface TopicPlacement {
  readonly topicId: string
  readonly partId?: string
}

/** The key of a placement: `topic`, or `topic/part` for a part of a topic shown in parts. */
export function placementKeyOf(placement: TopicPlacement): string {
  return placement.partId === undefined ? placement.topicId : `${placement.topicId}/${placement.partId}`
}

/** The topic and part of the list that a placement names, or a violation when it names none, or misses or invents a part. */
export function resolvePlacement(
  placement: TopicPlacement,
  topics: readonly Topic[]
): { readonly topic: Topic; readonly part?: TopicPart } {
  const topic = topics.find((candidate) => candidate.id === placement.topicId)
  if (topic === undefined) {
    throw new DomainRuleViolation(`the topic "${placement.topicId}" is not in the topic list`)
  }
  if (topic.parts.length === 0) {
    if (placement.partId !== undefined) {
      throw new DomainRuleViolation(`the topic "${topic.id}" has no parts, but a part "${placement.partId}" was named`)
    }
    return { topic }
  }
  const part = topic.parts.find((candidate) => candidate.id === placement.partId)
  if (part === undefined) {
    throw new DomainRuleViolation(
      `the topic "${topic.id}" is shown in parts, and "${String(placement.partId)}" is none of them`
    )
  }
  return { topic, part }
}
