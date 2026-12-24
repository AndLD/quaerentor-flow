import { DomainRuleViolation } from '@quaerentor/kernel'
import type { FilledFixedItem } from './fixed-item.js'
import type { Item } from './item.js'
import type { Topic, TopicPart } from './topic.js'
import { resolvePlacement } from './topic-placement.js'

/** The items of one part of a topic shown in parts, most important first. */
export interface DigestPart {
  readonly part: TopicPart
  readonly items: readonly Item[]
}

/**
 * One topic of a digest with its listed items, most important first. A topic without parts holds its items in `items` and no `parts`;
 * a topic shown in parts holds them in `parts`, in the order of the list, and `items` is empty. `fixed` holds the topic's fixed items that
 * the run filled (task 8.6), by their position; a topic shown in parts has none.
 */
export interface DigestSection {
  readonly topic: Topic
  readonly items: readonly Item[]
  readonly parts: readonly DigestPart[]
  readonly fixed: readonly FilledFixedItem[]
}

/** What a run's post lists: its topics in the order of the list, the items it lists in the order it shows them, and the items over the item limit. */
export interface Digest {
  readonly sections: readonly DigestSection[]
  readonly listed: readonly Item[]
  readonly skipped: readonly Item[]
}

/**
 * The digest of a run's items ([publishing: the post, topics](../../../../docs/product/publishing.md#topics)): the most important items of
 * each topic up to the topic's own limit, if it has one (I-189; the whole topic when it is shown in parts), then the most important of those
 * up to the item limit of the post are listed (on a tie, the earlier item of the run), grouped by topic in the order of the list, a topic or
 * part with no listed item left out; the others are skipped. The topic's limit counts first, so the places that a topic leaves go to the others. The run's filled fixed items (task 8.6) join their topics outside the item limit, by their
 * position, and a topic whose only item is a fixed one is shown. A run with no item makes no post: `undefined`.
 */
export function composeDigest(
  items: readonly Item[],
  topics: readonly Topic[],
  itemLimit: number,
  fixedItems: readonly FilledFixedItem[] = []
): Digest | undefined {
  if (!Number.isInteger(itemLimit) || itemLimit < 1) {
    throw new DomainRuleViolation(`the item limit must be a whole number of at least 1, not ${String(itemLimit)}`)
  }
  if (items.length === 0) {
    return undefined
  }
  const placed = items.map((item) => ({ item, ...resolvePlacement(item.placement, topics) }))
  const byImportance = [...placed].sort((a, b) => b.item.importance - a.item.importance)
  const taken = new Map<Topic, number>()
  const withinTopics = byImportance.filter(({ topic }) => {
    const count = taken.get(topic) ?? 0
    if (topic.itemLimit !== undefined && count >= topic.itemLimit) return false
    taken.set(topic, count + 1)
    return true
  })
  const kept = new Set(withinTopics.slice(0, itemLimit).map((entry) => entry.item))
  const listedOf = (topic: Topic, part?: TopicPart): Item[] =>
    byImportance
      .filter((entry) => kept.has(entry.item) && entry.topic === topic && entry.part === part)
      .map((entry) => entry.item)

  const fixedOf = (topic: Topic): FilledFixedItem[] =>
    fixedItems.filter((item) => item.topicId === topic.id).sort((a, b) => a.position - b.position)

  const sections = topics
    .map((topic): DigestSection => {
      if (topic.parts.length === 0) {
        return { topic, items: listedOf(topic), parts: [], fixed: fixedOf(topic) }
      }
      const parts = topic.parts
        .map((part) => ({ part, items: listedOf(topic, part) }))
        .filter((entry) => entry.items.length > 0)
      return { topic, items: [], parts, fixed: [] }
    })
    .filter((section) => section.items.length > 0 || section.parts.length > 0 || section.fixed.length > 0)

  const listed = sections.flatMap((section) => [...section.items, ...section.parts.flatMap((entry) => entry.items)])
  const skipped = byImportance.filter((entry) => !kept.has(entry.item)).map((entry) => entry.item)
  return { sections, listed, skipped }
}

/** The digest with each of its items replaced by the item of `items` that has its id (the language check's corrected texts); the grouping and the order stay. */
export function withItems(digest: Digest, items: readonly Item[]): Digest {
  const byId = new Map(items.map((item) => [item.id, item]))
  const replaced = (list: readonly Item[]): Item[] => list.map((item) => byId.get(item.id) ?? item)
  return {
    sections: digest.sections.map((section) => ({
      ...section,
      items: replaced(section.items),
      parts: section.parts.map((entry) => ({ ...entry, items: replaced(entry.items) }))
    })),
    listed: replaced(digest.listed),
    skipped: digest.skipped
  }
}

/**
 * The digest without the items of `ids`, which join its skipped ones (I-16: a text of theirs is not in Ukrainian); a topic or part left
 * with nothing to show is left out.
 */
export function withoutItems(digest: Digest, ids: ReadonlySet<string>): Digest {
  const kept = (list: readonly Item[]): Item[] => list.filter((item) => !ids.has(item.id))
  return {
    sections: digest.sections
      .map((section) => ({
        ...section,
        items: kept(section.items),
        parts: section.parts
          .map((entry) => ({ ...entry, items: kept(entry.items) }))
          .filter((entry) => entry.items.length > 0)
      }))
      .filter((section) => section.items.length > 0 || section.parts.length > 0 || section.fixed.length > 0),
    listed: kept(digest.listed),
    skipped: [...digest.skipped, ...digest.listed.filter((item) => ids.has(item.id))]
  }
}
