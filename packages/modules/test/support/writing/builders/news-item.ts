import type { NewsItem } from '../../../../src/writing/domain/news-item.js'
import { takeNewsItem } from '../../../../src/writing/domain/news-item.js'

/** A taken news item of the run `run-1`, with `changes` laid over it. */
export function aNewsItem(changes: Partial<NewsItem> = {}): NewsItem {
  const id = changes.id ?? 'item-1'
  return {
    ...takeNewsItem({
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
