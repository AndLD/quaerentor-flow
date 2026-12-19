import { DomainRuleViolation } from '@quaerentor/kernel'
import { ItemState } from './item-state.js'
import type { TopicPlacement } from './topic-placement.js'

/** One item that a search run found and took. */
export interface Item {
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
  /** How important the item is: a post that is over the item limit lists the most important ones. Higher is more important. */
  readonly importance: number
  readonly state: ItemState
}

export type ItemFields = Omit<Item, 'state'>

/** An item as a run takes it, in the taken state; it needs a topic, a title, a link and a finite importance. */
export function takeItem(fields: ItemFields): Item {
  for (const [name, value] of [
    ['id', fields.id],
    ['run id', fields.runId],
    ['title', fields.title],
    ['link', fields.link],
    ['topic', fields.placement.topicId]
  ] as const) {
    if (value.trim() === '') {
      throw new DomainRuleViolation(`an item needs a ${name}`)
    }
  }
  if (!Number.isFinite(fields.importance)) {
    throw new DomainRuleViolation(`the item ${fields.id} has no finite importance`)
  }
  return { ...fields, state: ItemState.Taken }
}

/** The item as its post lists it. */
export function listItem(item: Item): Item {
  return settle(item, ItemState.Listed)
}

/** The item as its post leaves it out, over the item limit. */
export function skipItem(item: Item): Item {
  return settle(item, ItemState.Skipped)
}

/** The item as its post leaves it out after listing it, because a text of it is not in Ukrainian (I-16). */
export function leaveOutItem(item: Item): Item {
  if (item.state === ItemState.Skipped) {
    throw new DomainRuleViolation(`the item ${item.id} is already ${item.state}`)
  }
  return { ...item, state: ItemState.Skipped }
}

function settle(item: Item, state: ItemState): Item {
  if (item.state !== ItemState.Taken) {
    throw new DomainRuleViolation(`the item ${item.id} is already ${item.state}`)
  }
  return { ...item, state }
}
