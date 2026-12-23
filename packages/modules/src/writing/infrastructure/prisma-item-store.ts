import { normalizeLink } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { ItemModel } from '../../generated/prisma/models.js'
import type { ItemRepository } from '../application/item-repository.js'
import type { ItemStore } from '../application/item-store.js'
import type { Item } from '../domain/item.js'
import { ItemState } from '../domain/item-state.js'

const itemOf = (row: ItemModel): Item => ({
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
  state: ItemState.Taken
})

/** The stories of the bots in the store, each run seeing those of its bot's other runs. */
export class PrismaItemStore implements ItemStore {
  constructor(
    private readonly database: Database,
    private readonly clock: { now(): Date }
  ) {}

  forRun(botId: string, runId: string): ItemRepository {
    const { database, clock } = this
    // The items of a post that was dropped with its items freed are taken by no one: a later run may take them again (task 24.4)
    const others = { botId, runId: { not: runId }, freedAt: null }
    return {
      async addRun(items: readonly Item[]): Promise<void> {
        const createdAt = clock.now()
        await database.$transaction([
          database.item.deleteMany({ where: { runId } }),
          database.item.createMany({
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
        const rows = await database.item.findMany({
          where: { ...others, normalizedLink: { in: [...normalizedLinks] } },
          select: { normalizedLink: true }
        })
        return new Set(rows.map((row) => row.normalizedLink))
      },
      async ofThisRun(): Promise<readonly Item[]> {
        const rows = await database.item.findMany({ where: { botId, runId }, orderBy: { publishedAt: 'asc' } })
        return rows.map(itemOf)
      },
      async publishedSince(since: Date): Promise<readonly Item[]> {
        const rows = await database.item.findMany({
          where: { ...others, publishedAt: { gte: since } },
          orderBy: { publishedAt: 'asc' }
        })
        return rows.map(itemOf)
      }
    }
  }
}
