import type { ItemCandidate } from '@quaerentor/kernel'
import type { SelectedCandidate } from '../../../../src/writing/domain/selected-candidate.js'

/** A candidate found by the search, named `name`, with `changes` laid over it. */
export function aCandidate(name: string, changes: Partial<ItemCandidate> = {}): ItemCandidate {
  return {
    title: `Новина ${name}`,
    link: `https://example.com/news/${name}`,
    source: 'example.com',
    summary: `Коротко про новину ${name}.`,
    publishedAt: new Date('2026-12-01T09:00:00Z'),
    foundBy: ['tavily'],
    ...changes
  }
}

/** A candidate the selection kept under the economy topic, with the importance `importance`. */
export function aSelected(name: string, importance = 3, changes: Partial<ItemCandidate> = {}): SelectedCandidate {
  return { candidate: aCandidate(name, changes), placement: { topicId: 'economy' }, importance }
}
