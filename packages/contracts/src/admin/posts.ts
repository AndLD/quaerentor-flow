import { DELIVERY_STATE } from '@quaerentor/kernel/terms'
import { z } from 'zod'

// The posts of every bot in the admin area (task 13.5): the recent posts with their take-down and resend, and the statistics.

/** The longest search the list takes. */
export const LONGEST_POST_SEARCH = 100

/** The periods of the statistics (0.1.0's: today, the last 7 and the last 30 days), each from a start of a day. */
export const STATISTICS_PERIOD = { Today: 'today', Last7Days: 'last7Days', Last30Days: 'last30Days' } as const
export type StatisticsPeriod = (typeof STATISTICS_PERIOD)[keyof typeof STATISTICS_PERIOD]

/** The place in the list after which the next page begins: the newest post is first, and the run's id breaks a tie of two. */
export const adminPostCursorSchema = z.strictObject({ at: z.iso.datetime(), runId: z.uuid() })

/** A search of the list, by a body so that an email is in no address and no log of one; the page after a cursor. */
export const adminPostSearchSchema = z.strictObject({
  /** Part of the bot's name or of its owner's email, or the whole id of the bot or of the run. */
  search: z.string().trim().max(LONGEST_POST_SEARCH).optional(),
  after: adminPostCursorSchema.optional()
})

/** A run's post as it went to one destination. */
export const adminDeliverySchema = z.object({
  destinationId: z.string(),
  chat: z.string(),
  state: z.enum(DELIVERY_STATE),
  error: z.string().nullable()
})

/** A post of any bot: the run that made it, its bot and owner, and how it went to each destination. */
export const adminPostSchema = z.object({
  runId: z.uuid(),
  botId: z.uuid(),
  botName: z.string(),
  ownerEmail: z.string().nullable(),
  /** When its first message set out. */
  at: z.iso.datetime(),
  destinations: z.array(adminDeliverySchema)
})

export const adminPostListSchema = z.object({
  posts: z.array(adminPostSchema),
  /** The cursor of the next page; none on the last one. */
  next: adminPostCursorSchema.nullable()
})

const count = z.number().int().nonnegative()

/** What happened in a period: the news found and taken, and the posts published, rejected and deleted. */
export const periodCountsSchema = z.object({
  found: count,
  taken: count,
  published: count,
  rejected: count,
  deleted: count
})

const destinationCounts = z.object({ published: count, deleted: count })

export const adminPostStatisticsSchema = z.object({
  periods: z.object({ today: periodCountsSchema, last7Days: periodCountsSchema, last30Days: periodCountsSchema }),
  /** For each channel a post reached or left in the longest period, its posts published and deleted. */
  channels: z.array(
    z.object({
      chat: z.string(),
      today: destinationCounts,
      last7Days: destinationCounts,
      last30Days: destinationCounts
    })
  )
})

/** The same figures for one bot, read by its user in the cabinet (I-114). */
export const botStatisticsSchema = adminPostStatisticsSchema

export type BotStatistics = z.infer<typeof botStatisticsSchema>
export type AdminPostSearch = z.infer<typeof adminPostSearchSchema>
export type AdminDelivery = z.infer<typeof adminDeliverySchema>
export type AdminPost = z.infer<typeof adminPostSchema>
export type AdminPostList = z.infer<typeof adminPostListSchema>
export type PeriodCounts = z.infer<typeof periodCountsSchema>
export type AdminPostStatistics = z.infer<typeof adminPostStatisticsSchema>
