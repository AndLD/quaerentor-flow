import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { API_KEY_PROVIDER } from '../bots/secrets.js'
import { SETUP_STEP } from '../test-mode/setup-marks.js'

// The service's own resources on the dashboard of the admin area (task 21.7): each key and the Telegram bot, their checks and use, what the
// test mode brings, and its limits. No key is ever part of it.

const count = z.number().int().nonnegative()

/** The target of the check of the service's Telegram bot; every other target is a key's id. */
export const SERVICE_BOT_CHECK = 'telegram-bot'

/** Why the last check of a key or of the bot failed. */
export const SERVICE_CHECK_REASON = { Refused: 'refused', Unavailable: 'unavailable' } as const
export type ServiceCheckReason = (typeof SERVICE_CHECK_REASON)[keyof typeof SERVICE_CHECK_REASON]

export const serviceCheckSchema = z.object({
  /** The last good answer, and the last bad one with why. */
  okAt: z.iso.datetime().nullable(),
  badAt: z.iso.datetime().nullable(),
  reason: z.enum(SERVICE_CHECK_REASON).nullable()
})

export const serviceKeyResourceSchema = z.object({
  id: z.uuid(),
  provider: z.enum(API_KEY_PROVIDER),
  label: z.string(),
  /** The requests of the period that the key may make; for Tavily, its credits. */
  cap: count,
  period: z.string(),
  requests: count,
  /** Of `requests`, those of the bots of users on the service's keys; the rest are test runs'. */
  botRequests: count,
  inputTokens: count,
  outputTokens: count,
  costMicros: count,
  left: count,
  /** Why it is out of use; null when it can be used. */
  outFor: z.string().nullable(),
  /** The day the cap would end at the pace of the last week, where that comes before the period ends. */
  endsOn: z.iso.date().nullable(),
  check: serviceCheckSchema,
  /** The requests of each of the last 30 days, oldest first. */
  days: z.array(z.object({ day: z.iso.date(), requests: count }))
})

export const testDaySchema = z.object({
  day: z.iso.date(),
  /** Every test run of the day, and among them those with nothing to show, those refused for their topics and those that failed. */
  runs: count,
  empty: count,
  refused: count,
  failed: count
})

export const funnelStepSchema = z.object({
  step: z.enum(SETUP_STEP),
  /** How many users of the week reached the step, how many went no further, and how long after their sign-up they reached it (median). */
  reached: count,
  stopped: count,
  medianMinutes: count.nullable()
})

export const funnelWeekSchema = z.object({
  /** The Monday of the week of the sign-up, in UTC. */
  week: z.iso.date(),
  signedUp: count,
  steps: z.array(funnelStepSchema)
})

/** The limits of the test mode that an admin may change (record 0013), each as the service applies it now. */
export const testLimitsSchema = z.strictObject({
  perUser: count.max(1000),
  perUserADay: count.max(1000),
  serviceADay: count.max(100_000),
  startedPerUserADay: count.max(1000),
  perAddressADay: count.max(1000),
  keptForNewcomers: count.max(100_000),
  judgementsPerUserADay: count.max(1000),
  ideasPerUserADay: count.max(1000),
  ideasADay: count.max(100_000),
  widerPerUser: count.max(1000),
  widerADay: count.max(100_000),
  /** The part of every service key's cap, in hundredths, kept for the test runs; the bots of users on the service's keys never use it. */
  keptForTestsPercent: count.max(100).default(30)
})

export const serviceResourcesSchema = z.object({
  keys: z.array(serviceKeyResourceSchema),
  /** The service's Telegram bot's check; all null before its first one. */
  bot: serviceCheckSchema,
  testDays: z.array(testDaySchema),
  funnel: z.array(funnelWeekSchema),
  limits: testLimitsSchema
})

export const serviceActionSchema = z.object({ done: z.literal(true) })

export type ServiceCheck = z.infer<typeof serviceCheckSchema>
export type ServiceKeyResource = z.infer<typeof serviceKeyResourceSchema>
export type TestDay = z.infer<typeof testDaySchema>
export type FunnelWeek = z.infer<typeof funnelWeekSchema>
export type TestLimits = z.infer<typeof testLimitsSchema>
export type ServiceResources = z.infer<typeof serviceResourcesSchema>
export type ServiceAction = z.infer<typeof serviceActionSchema>

/** The runner's look at the service's keys and bot, on its schedule. */
export const SERVICE_WATCH_TASK = { Look: 'look', Digests: 'digests' } as const

export const serviceWatchJobSchema = z.object({ task: z.enum(SERVICE_WATCH_TASK) })
export type ServiceWatchJob = z.infer<typeof serviceWatchJobSchema>

/** The queue of that look, which the runners consume: they alone open the keys and hold the bot's token. */
export const serviceWatchQueue: QueueDefinition<ServiceWatchJob> = {
  name: 'service-watch',
  parse: (value) => serviceWatchJobSchema.parse(value)
}
