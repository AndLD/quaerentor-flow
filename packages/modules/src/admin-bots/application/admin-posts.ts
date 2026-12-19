import {
  type AdminPostList,
  type AdminPostSearch,
  type AdminPostStatistics,
  STATISTICS_PERIOD,
  type StatisticsPeriod
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { dayStartOf } from '../../bots/index.js'
import type { Publications } from '../../publishing/index.js'
import type { AdminPostStore, ChannelCounts } from './admin-post-store.js'
import { actingAs } from './bot-admin.js'

export const ADMIN_POSTS = Symbol('AdminPosts')

/** How many posts a page of the list holds. */
export const ADMIN_POSTS_PAGE_SIZE = 20

/** The time zone the periods of the statistics begin in (the service's default). */
export const STATISTICS_TIME_ZONE = 'Europe/Kyiv'

const NONE = { published: 0, deleted: 0 }

/**
 * The posts of every bot for the admins (task 13.5): the recent ones, their take-down and resend, and what happened per period and channel.
 * An admin acts through the owner's own service, so that the runner does for them what it does for the owner.
 */
export class AdminPosts {
  constructor(
    private readonly store: AdminPostStore,
    private readonly publications: Pick<Publications, 'resend' | 'takeDown'>,
    private readonly clock: Clock
  ) {}

  async search({ search = '', after }: AdminPostSearch): Promise<AdminPostList> {
    const found = await this.store.page(
      search,
      after === undefined ? null : { at: new Date(after.at), runId: after.runId },
      ADMIN_POSTS_PAGE_SIZE + 1
    )
    const posts = found.slice(0, ADMIN_POSTS_PAGE_SIZE)
    const last = posts.at(-1)
    return {
      posts: posts.map((post) => ({ ...post, at: post.at.toISOString(), destinations: [...post.destinations] })),
      next: found.length > posts.length && last !== undefined ? { at: last.at.toISOString(), runId: last.runId } : null
    }
  }

  async statistics(): Promise<AdminPostStatistics> {
    const now = this.clock.now()
    const starts: Record<StatisticsPeriod, Date> = {
      [STATISTICS_PERIOD.Today]: dayStartOf(now, STATISTICS_TIME_ZONE, 0),
      [STATISTICS_PERIOD.Last7Days]: dayStartOf(now, STATISTICS_TIME_ZONE, 6),
      [STATISTICS_PERIOD.Last30Days]: dayStartOf(now, STATISTICS_TIME_ZONE, 29)
    }
    const [today, last7Days, last30Days] = await Promise.all(
      Object.values(STATISTICS_PERIOD).map(async (period) => ({
        counts: await this.store.countsSince(starts[period]),
        channels: await this.store.channelsSince(starts[period])
      }))
    )
    if (today === undefined || last7Days === undefined || last30Days === undefined)
      throw new Error('A period is missing')
    const of = (channels: readonly ChannelCounts[], chat: string): { published: number; deleted: number } => {
      const found = channels.find((channel) => channel.chat === chat)
      return found === undefined ? NONE : { published: found.published, deleted: found.deleted }
    }
    const periods: Record<StatisticsPeriod, AdminPostStatistics['periods']['today']> = {
      [STATISTICS_PERIOD.Today]: today.counts,
      [STATISTICS_PERIOD.Last7Days]: last7Days.counts,
      [STATISTICS_PERIOD.Last30Days]: last30Days.counts
    }
    return {
      periods,
      // Every channel of a shorter period is one of the longest
      channels: last30Days.channels.map(({ chat }) => ({
        chat,
        today: of(today.channels, chat),
        last7Days: of(last7Days.channels, chat),
        last30Days: of(last30Days.channels, chat)
      }))
    }
  }

  /** False when there is no such bot or the run is not its own. */
  async takeDown(botId: string, runId: string): Promise<boolean> {
    const ownerId = await this.store.ownerOf(botId)
    return ownerId !== null && (await this.publications.takeDown(actingAs(ownerId), botId, runId))
  }

  async resend(botId: string, runId: string): Promise<boolean> {
    const ownerId = await this.store.ownerOf(botId)
    return ownerId !== null && (await this.publications.resend(actingAs(ownerId), botId, runId))
  }
}
