import { normalizeLink } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { NewsItemRepository } from '../application/news-item-repository.js'
import type { NewsItemStore } from '../application/news-item-store.js'
import type { NewsItem } from '../domain/news-item.js'
import { NewsItemState } from '../domain/news-item-state.js'

/** The stories of the bots in the store, each run seeing those of its bot's other runs. */
export class PrismaNewsItemStore implements NewsItemStore {
  constructor(
    private readonly database: Database,
    private readonly clock: { now(): Date }
  ) {}

  forRun(botId: string, runId: string): NewsItemRepository {
    const { database, clock } = this
    const others = { botId, runId: { not: runId } }
    return {
      async addRun(items: readonly NewsItem[]): Promise<void> {
        const createdAt = clock.now()
        await database.$transaction([
          database.newsItem.deleteMany({ where: { runId } }),
          database.newsItem.createMany({
            data: items.map(({ id, title, link, source, summary, publishedAt, foundBy, placement, importance }) => ({
              id,
              botId,
              runId,
              title,
              link,
              normalizedLink: normalizeLink(link),
              source,
              summary,
              publishedAt,
              foundBy: [...(foundBy ?? [])],
              topicId: placement.topicId,
              partId: placement.partId ?? null,
              importance,
              createdAt
            }))
          })
        ])
      },
      async storedLinks(normalizedLinks: readonly string[]): Promise<ReadonlySet<string>> {
        const rows = await database.newsItem.findMany({
          where: { ...others, normalizedLink: { in: [...normalizedLinks] } },
          select: { normalizedLink: true }
        })
        return new Set(rows.map((row) => row.normalizedLink))
      },
      async publishedSince(since: Date): Promise<readonly NewsItem[]> {
        const rows = await database.newsItem.findMany({
          where: { ...others, publishedAt: { gte: since } },
          orderBy: { publishedAt: 'asc' }
        })
        return rows.map((row) => ({
          id: row.id,
          runId: row.runId,
          title: row.title,
          link: row.link,
          source: row.source,
          foundBy: row.foundBy,
          summary: row.summary,
          publishedAt: row.publishedAt,
          placement: { topicId: row.topicId, ...(row.partId !== null && { partId: row.partId }) },
          importance: row.importance,
          state: NewsItemState.Taken
        }))
      }
    }
  }
}
