import { RUNNER_GROUP_NAME } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { BOT_STATE } from '../bots/bot.js'
import { adminBotCursorSchema } from './bots.js'
import { deadLetterSchema } from './dashboard.js'

// The queues and the runner groups of the admin area (task 13.12): every failed job of a queue, tried again or dropped one by one or all of a
// queue at once, and which runner group takes which bots, with the health of its runner and its queues.

/** How many of a queue's failed jobs the page of the queues lists, the newest first; the count above it says how many there are. */
export const FAILED_JOBS_LISTED = 100

/** How many failed jobs one press of "try all again" or "drop all" takes at most: the rest waits for the next press. */
export const FAILED_JOBS_PER_PRESS = 500

/** How many bots a page of the bots of a runner group holds. */
export const RUNNER_BOTS_PAGE_SIZE = 20

const count = z.number().int().nonnegative()

/** What a queue holds, and how many runners take its jobs now. */
export const queueFigureSchema = z.object({
  waiting: count,
  active: count,
  delayed: count,
  failed: count,
  /** How many runners are taking its jobs. */
  runners: count
})

/** A queue of the page of the queues: its figures and its failed jobs, the newest first. */
export const failedJobsOfQueueSchema = queueFigureSchema.extend({
  name: z.string(),
  jobs: z.array(deadLetterSchema)
})

export const adminQueuesSchema = z.object({
  /** False while the queue's server does not answer: nothing else is read of it. */
  reachable: z.boolean(),
  queues: z.array(failedJobsOfQueueSchema)
})

/** The queue whose failed jobs are all tried again or all dropped. */
export const failedJobsActionSchema = z.strictObject({ queue: z.string().min(1).max(200) })

/** How many jobs the action took. */
export const failedJobsHandledSchema = z.object({ count })

/** A queue of a runner group, as its row shows it. */
export const runnerQueueSchema = queueFigureSchema.extend({ name: z.string() })

/** A runner group: whether a runner takes its runs, its bots by state, and its queues. */
export const runnerGroupSummarySchema = z.object({
  group: z.string(),
  /** A runner takes the starts of its runs. */
  up: z.boolean(),
  bots: z.object({ active: count, paused: count }),
  queues: z.array(runnerQueueSchema)
})

export const adminRunnersSchema = z.object({
  reachable: z.boolean(),
  groups: z.array(runnerGroupSummarySchema)
})

/** A page of a group's bots after a cursor: the newest bot first. */
export const runnerBotsRequestSchema = z.strictObject({ after: adminBotCursorSchema.optional() })

export const runnerBotSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  state: z.enum(BOT_STATE),
  /** None for an admin who may not see the users. */
  owner: z.object({ id: z.uuid(), email: z.string().nullable() }).nullable()
})

export const runnerBotsSchema = z.object({
  bots: z.array(runnerBotSchema),
  next: adminBotCursorSchema.nullable()
})

/** The group a bot is moved to: any name a runner may be started with, a new one included. */
export const runnerGroupChangeSchema = z.strictObject({ group: z.string().regex(RUNNER_GROUP_NAME) })

/** The group the bot is in now, and the one it was in. */
export const runnerGroupChangedSchema = z.object({ group: z.string(), before: z.string() })

export type QueueFigure = z.infer<typeof queueFigureSchema>
export type FailedJobsOfQueue = z.infer<typeof failedJobsOfQueueSchema>
export type AdminQueues = z.infer<typeof adminQueuesSchema>
export type FailedJobsAction = z.infer<typeof failedJobsActionSchema>
export type RunnerGroupSummary = z.infer<typeof runnerGroupSummarySchema>
export type AdminRunners = z.infer<typeof adminRunnersSchema>
export type RunnerBotsRequest = z.infer<typeof runnerBotsRequestSchema>
export type RunnerBot = z.infer<typeof runnerBotSchema>
export type RunnerBots = z.infer<typeof runnerBotsSchema>
export type RunnerGroupChange = z.infer<typeof runnerGroupChangeSchema>
