import { DomainRuleViolation } from '@quaerentor/kernel'
import { NewsItemState } from './news-item-state.js'
import type { TopicPlacement } from './topic-placement.js'

/** One piece of news that a search run found and took. */
export interface NewsItem {
  readonly id: string
  /** The search run that took the item. */
  readonly runId: string
  readonly title: string
  readonly link: string
  /** The publisher of the item, as the search reported it. */
  readonly source: string
  /** The ids of the sources of the search that found the item (task 8.1); absent from the items taken before it. */
  readonly foundBy?: readonly string[]
  readonly summary: string
  readonly publishedAt: Date
  /** The one topic (and part) the item belongs to. */
  readonly placement: TopicPlacement
  /** How important the item is: a post that is over the news limit lists the most important ones. Higher is more important. */
  readonly importance: number
  readonly state: NewsItemState
}

export type NewsItemFields = Omit<NewsItem, 'state'>

/** A news item as a run takes it, in the taken state; it needs a topic, a title, a link and a finite importance. */
export function takeNewsItem(fields: NewsItemFields): NewsItem {
  for (const [name, value] of [
    ['id', fields.id],
    ['run id', fields.runId],
    ['title', fields.title],
    ['link', fields.link],
    ['topic', fields.placement.topicId]
  ] as const) {
    if (value.trim() === '') {
      throw new DomainRuleViolation(`a news item needs a ${name}`)
    }
  }
  if (!Number.isFinite(fields.importance)) {
    throw new DomainRuleViolation(`the news item ${fields.id} has no finite importance`)
  }
  return { ...fields, state: NewsItemState.Taken }
}

/** The item as its post lists it. */
export function listNewsItem(item: NewsItem): NewsItem {
  return settle(item, NewsItemState.Listed)
}

/** The item as its post leaves it out, over the news limit. */
export function skipNewsItem(item: NewsItem): NewsItem {
  return settle(item, NewsItemState.Skipped)
}

/** The item as its post leaves it out after listing it, because a text of it is not in Ukrainian (I-16). */
export function leaveOutNewsItem(item: NewsItem): NewsItem {
  if (item.state === NewsItemState.Skipped) {
    throw new DomainRuleViolation(`the news item ${item.id} is already ${item.state}`)
  }
  return { ...item, state: NewsItemState.Skipped }
}

function settle(item: NewsItem, state: NewsItemState): NewsItem {
  if (item.state !== NewsItemState.Taken) {
    throw new DomainRuleViolation(`the news item ${item.id} is already ${item.state}`)
  }
  return { ...item, state }
}
