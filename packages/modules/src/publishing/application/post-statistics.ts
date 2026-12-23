import {
  type AdminPostStatistics,
  type PeriodCounts,
  STATISTICS_PERIOD,
  type StatisticsPeriod
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { dayStartOf, SERVICE_TIME_ZONE } from '../../bots/index.js'

/** The token of `PostStatistics` among the providers. */
export const POST_STATISTICS = Symbol('PostStatistics')

/** A channel's posts since a moment. */
export interface ChannelCounts {
  readonly chat: string
  readonly published: number
  readonly deleted: number
}

/**
 * The store the counts are read from. A bot's id narrows them to that bot (deleted or not); none counts every bot together. A preview, a test
 * run and a channel test are not posts of the bot: they find and take nothing, and send to no live channel.
 */
export interface StatisticsStore {
  countsSince(since: Date, botId: string | null): Promise<PeriodCounts>
  channelsSince(since: Date, botId: string | null): Promise<readonly ChannelCounts[]>
}

const NONE = { published: 0, deleted: 0 }

/**
 * What happened in the last days, as the first version's `/stats` and `/channels` told it: the news found and taken, the posts published,
 * rejected and deleted for today, 7 and 30 days, each from the start of a day in the service's time zone, and per channel the posts
 * published to it and deleted from it. The admin area reads every bot together, a user their own bot.
 */
export class PostStatistics {
  constructor(
    private readonly store: StatisticsStore,
    private readonly clock: Clock
  ) {}

  /** The figures of one bot, or of every bot together when none is named. */
  async of(botId: string | null): Promise<AdminPostStatistics> {
    const now = this.clock.now()
    const starts: Record<StatisticsPeriod, Date> = {
      [STATISTICS_PERIOD.Today]: dayStartOf(now, SERVICE_TIME_ZONE, 0),
      [STATISTICS_PERIOD.Last7Days]: dayStartOf(now, SERVICE_TIME_ZONE, 6),
      [STATISTICS_PERIOD.Last30Days]: dayStartOf(now, SERVICE_TIME_ZONE, 29)
    }
    const read = async (since: Date): Promise<{ counts: PeriodCounts; channels: readonly ChannelCounts[] }> => ({
      counts: await this.store.countsSince(since, botId),
      channels: await this.store.channelsSince(since, botId)
    })
    const [today, last7Days, last30Days] = await Promise.all([
      read(starts[STATISTICS_PERIOD.Today]),
      read(starts[STATISTICS_PERIOD.Last7Days]),
      read(starts[STATISTICS_PERIOD.Last30Days])
    ])
    const of = (channels: readonly ChannelCounts[], chat: string): { published: number; deleted: number } => {
      const found = channels.find((channel) => channel.chat === chat)
      return found === undefined ? NONE : { published: found.published, deleted: found.deleted }
    }
    return {
      periods: { today: today.counts, last7Days: last7Days.counts, last30Days: last30Days.counts },
      // Every channel of a shorter period is one of the longest
      channels: last30Days.channels.map(({ chat }) => ({
        chat,
        today: of(today.channels, chat),
        last7Days: of(last7Days.channels, chat),
        last30Days: of(last30Days.channels, chat)
      }))
    }
  }
}
