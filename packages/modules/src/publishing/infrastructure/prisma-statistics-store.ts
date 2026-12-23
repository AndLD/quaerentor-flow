import type { PeriodCounts } from '@quaerentor/contracts'
import { RUN_STATE, UNPUBLISHED_TRIGGERS } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { ChannelCounts, StatisticsStore } from '../application/post-statistics.js'

/** The counts of the posts of every bot, or of one, in the store (tasks 13.5 and I-114); a post is what a run sent, one delivery a destination. */
export class PrismaStatisticsStore implements StatisticsStore {
  constructor(private readonly database: Database) {}

  async countsSince(since: Date, botId: string | null): Promise<PeriodCounts> {
    const ofBot = botId === null ? {} : { botId }
    const [found, taken, rejected, published, deleted] = await Promise.all([
      this.database.runCandidate.count({
        where: { run: { ...ofBot, createdAt: { gte: since }, trigger: { notIn: [...UNPUBLISHED_TRIGGERS] } } }
      }),
      this.database.item.count({ where: { ...ofBot, createdAt: { gte: since } } }),
      this.database.run.count({
        where: {
          ...ofBot,
          createdAt: { gte: since },
          state: RUN_STATE.Rejected,
          trigger: { notIn: [...UNPUBLISHED_TRIGGERS] }
        }
      }),
      this.runsOfDeliveries({ ...ofBot, deliveredAt: { gte: since } }),
      this.runsOfDeliveries({ ...ofBot, deletedAt: { gte: since } })
    ])
    return { found, taken, published, rejected, deleted }
  }

  async channelsSince(since: Date, botId: string | null): Promise<readonly ChannelCounts[]> {
    const ofBot = botId === null ? {} : { botId }
    const count = (where: Prisma.DeliveryWhereInput): Promise<{ chat: string; _count: { _all: number } }[]> =>
      this.database.delivery
        .groupBy({ by: ['chat'], where: { ...ofBot, ...where }, _count: { _all: true } })
        .then((rows) => rows.map(({ chat, _count }) => ({ chat, _count })))
    const [published, deleted] = await Promise.all([
      count({ deliveredAt: { gte: since } }),
      count({ deletedAt: { gte: since } })
    ])
    const of = (rows: typeof published, chat: string): number => rows.find((row) => row.chat === chat)?._count._all ?? 0
    return [...new Set([...published, ...deleted].map((row) => row.chat))]
      .sort((first, second) => first.localeCompare(second))
      .map((chat) => ({ chat, published: of(published, chat), deleted: of(deleted, chat) }))
  }

  /** How many posts the deliveries that match belong to: one a run, however many destinations. */
  private async runsOfDeliveries(where: Prisma.DeliveryWhereInput): Promise<number> {
    return (await this.database.delivery.findMany({ where, distinct: ['runId'], select: { runId: true } })).length
  }
}
