import { RUN_STATE } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { TOPIC_REFUSAL_KIND } from '../test-mode/test-mode.js'

// The dashboard of the admin area (task 13.7): the health of the services, today's runs and failures, the queues with their dead letters,
// and the use of what the service has of its providers and its server.

/** A service whose health the dashboard shows; the runners have one line for each group. */
export const DASHBOARD_SERVICE = { Api: 'api', Database: 'database', Queue: 'queue', Runner: 'runner' } as const

/** What the dashboard measures the use of, in bytes. */
export const USAGE_RESOURCE = {
  DatabaseStorage: 'databaseStorage',
  QueueMemory: 'queueMemory',
  Memory: 'memory',
  Disk: 'disk'
} as const

const count = z.number().int().nonnegative()

export const serviceHealthSchema = z.object({
  service: z.enum(DASHBOARD_SERVICE),
  /** The runner group, for a runner. */
  group: z.string().nullable(),
  up: z.boolean()
})

export const failedRunSchema = z.object({
  runId: z.uuid(),
  botId: z.uuid(),
  botName: z.string(),
  ownerEmail: z.string().nullable(),
  state: z.enum(RUN_STATE),
  /** What the stage that failed said; none where no stage kept a reason. */
  error: z.string().nullable(),
  at: z.iso.datetime()
})

export const queueHealthSchema = z.object({
  name: z.string(),
  waiting: count,
  active: count,
  delayed: count,
  failed: count
})

export const deadLetterSchema = z.object({
  queue: z.string(),
  id: z.string(),
  /** What the job was about, when it says so. */
  botId: z.string().nullable(),
  runId: z.string().nullable(),
  reason: z.string(),
  failedAt: z.iso.datetime().nullable()
})

export const resourceUsageSchema = z.object({
  resource: z.enum(USAGE_RESOURCE),
  used: count,
  /** What is there to use; none where nothing limits it. */
  limit: count.nullable()
})

/** The refusals of topics by the test mode (record 0013): counted by kind, and the newest ones their users reported as wrong. */
export const topicRefusalsSchema = z.object({
  counts: z.array(z.object({ kind: z.enum(TOPIC_REFUSAL_KIND), refused: count, reported: count })),
  reports: z.array(
    z.object({
      /** None for an admin who may not see the users. */
      userId: z.uuid().nullable(),
      kind: z.enum(TOPIC_REFUSAL_KIND),
      reportedAt: z.iso.datetime()
    })
  )
})

export const adminDashboardSchema = z.object({
  services: z.array(serviceHealthSchema),
  runs: z.object({
    /** Today's runs, previews aside. */
    total: count,
    failed: count,
    /** The newest of those that failed or delivered nothing. */
    failures: z.array(failedRunSchema)
  }),
  queues: z.array(queueHealthSchema),
  deadLetters: z.array(deadLetterSchema),
  usage: z.array(resourceUsageSchema),
  topicRefusals: topicRefusalsSchema
})

/** Which job of the dead letters an action is about. */
export const deadLetterActionSchema = z.strictObject({
  queue: z.string().min(1).max(200),
  id: z.string().min(1).max(200)
})

export const deadLetterHandledSchema = z.object({ done: z.literal(true) })

export type DashboardService = (typeof DASHBOARD_SERVICE)[keyof typeof DASHBOARD_SERVICE]
export type UsageResource = (typeof USAGE_RESOURCE)[keyof typeof USAGE_RESOURCE]
export type ServiceHealth = z.infer<typeof serviceHealthSchema>
export type FailedRun = z.infer<typeof failedRunSchema>
export type QueueHealth = z.infer<typeof queueHealthSchema>
export type DeadLetterEntry = z.infer<typeof deadLetterSchema>
export type ResourceUsage = z.infer<typeof resourceUsageSchema>
export type AdminDashboard = z.infer<typeof adminDashboardSchema>
export type TopicRefusals = z.infer<typeof topicRefusalsSchema>
export type DeadLetterAction = z.infer<typeof deadLetterActionSchema>
