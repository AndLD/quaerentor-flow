import type { Item } from '../../../../src/writing/domain/item.js'
import { takeItem } from '../../../../src/writing/domain/item.js'

/** A taken item of the run `run-1`, with `changes` laid over it. */
export function anItem(changes: Partial<Item> = {}): Item {
  const id = changes.id ?? 'item-1'
  return {
    ...takeItem({
      id,
      runId: 'run-1',
      title: `Новина ${id}`,
      link: `https://example.com/news/${id}`,
      source: 'example.com',
      summary: 'Коротко про новину.',
      publishedAt: new Date('2026-12-01T09:00:00Z'),
      placement: { topicId: 'economy' },
      importance: 5
    }),
    ...changes
  }
}
