import { DEFAULT_RUNNER_GROUP, type QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { TRY_SETTINGS } from '../bots/bot-draft.js'

// The test mode (record 0013): who may run a test, what is left of the limits, and the post sent to the user's private chat.

/** What the user said of where they live, before their first test run. */
export const TEST_RESIDENCE = { Unanswered: 'unanswered', Outside: 'outside', Inside: 'inside' } as const
export type TestResidence = (typeof TEST_RESIDENCE)[keyof typeof TEST_RESIDENCE]

/** What became of the sending of a test run's post to the private chat. */
export const TEST_POST_STATE = { Sending: 'sending', Sent: 'sent', Failed: 'failed' } as const
export type TestPostState = (typeof TEST_POST_STATE)[keyof typeof TEST_POST_STATE]

const count = z.number().int().nonnegative()

export const testModeSchema = z.object({
  residence: z.enum(TEST_RESIDENCE),
  /** A test run can search the web too now: a key of Tavily has room, and the user's and the day's wider runs are not used up. */
  wider: z.boolean(),
  /** The account's time zone is one of the European Economic Area, Switzerland or the United Kingdom: no test run. */
  regionRefused: z.boolean(),
  /** A key of the service has room: without it no test run starts. */
  ready: z.boolean(),
  /** The test runs the user has left, in all and in the rolling 24 hours. */
  left: count,
  leftToday: count,
  /** When the user's next run of the day opens, while the day's are used up. */
  opensAt: z.iso.datetime().optional(),
  /** When the service's next run of the day opens, while the service's are used up. */
  serviceOpensAt: z.iso.datetime().optional(),
  /** The user asked to be told by email when a test is possible. */
  waiting: z.boolean(),
  /** An admin closed the test mode for the user: no test run. */
  closed: z.boolean(),
  /**
   * An admin put the user's bots on the service's keys (task 13.21): the country no longer stops their test runs, and the cabinet asks them
   * for no key.
   */
  serviceKeys: z.boolean()
})
export type TestMode = z.infer<typeof testModeSchema>

/**
 * The kinds of topics that the service's keys and Telegram bot do not serve (the product's plans and limits, the test mode); `provider` is what
 * the model's provider refuses by its own rules.
 */
export const TOPIC_REFUSAL_KIND = {
  Sexual: 'sexual',
  Sales: 'sales',
  Hatred: 'hatred',
  Violence: 'violence',
  Surveillance: 'surveillance',
  Fraud: 'fraud',
  Provider: 'provider'
} as const
export type TopicRefusalKind = (typeof TOPIC_REFUSAL_KIND)[keyof typeof TOPIC_REFUSAL_KIND]

export const topicRefusalSchema = z.object({
  kind: z.enum(TOPIC_REFUSAL_KIND),
  /** The topic of the bot's settings that is refused, as they name it; empty where the provider refused and named none. */
  topic: z.string(),
  /** The user reported the refusal as a wrong one. */
  reported: z.boolean()
})
export type TopicRefusal = z.infer<typeof topicRefusalSchema>

/** What the test mode says of a bot's topics as they are now: the refusal, or nothing where none is known. */
export const testRefusalSchema = z.object({ refusal: topicRefusalSchema.optional() })
export type TestRefusalAnswer = z.infer<typeof testRefusalSchema>

export const testResidenceSchema = z.object({ outside: z.boolean() })
export type TestResidenceAnswer = z.infer<typeof testResidenceSchema>

export const startTestRunSchema = z.object({
  /** The time zone of the browser, such as Europe/Kyiv; checked with the account's. */
  timeZone: z.string().min(1).max(64),
  /** Search the web with Tavily too, on the service's key; where none is left, the run searches the news alone. */
  wider: z.boolean().optional(),
  /** The draft of the bot's settings, which a bot that has one is tested by unless the live settings are asked for (task 21.15). */
  settings: z.enum(TRY_SETTINGS).optional()
})
export type StartTestRun = z.infer<typeof startTestRunSchema>

export const testPostSchema = z.object({
  state: z.enum(TEST_POST_STATE),
  at: z.iso.datetime()
})
export type TestPost = z.infer<typeof testPostSchema>

/** The id of the source that a wider test run searches beside the bot's own; no source of a bot's configuration has it. */
export const WIDER_SOURCE_ID = 'wider-search'

/** The id of the post that a test run writes for a bot with no channel. */
export const TEST_POST_DESTINATION = 'test-post'

/** A job of a group's queue of test posts: send the run's post to its user's private chat. */
export const testPostJobSchema = z.object({ runId: z.uuid() })
export type TestPostJob = z.infer<typeof testPostJobSchema>

/** The queue of the test posts of a runner group. */
export const testPostQueue = (group: string = DEFAULT_RUNNER_GROUP): QueueDefinition<TestPostJob> => ({
  name: `${group}.test-posts`,
  parse: (value) => testPostJobSchema.parse(value)
})

/** What the page is told of a test run's post: whether it was sent to the private chat, and whether it can be. */
export const testPostStatusSchema = z.object({
  /** A chat is joined, so the post can be sent. */
  chatJoined: z.boolean(),
  sent: testPostSchema.optional()
})
export type TestPostStatus = z.infer<typeof testPostStatusSchema>

/** The look at who waits to be told that a test is possible. */
export const TEST_WAIT_TASK = { Look: 'look' } as const

export const testWaitJobSchema = z.object({ task: z.enum(TEST_WAIT_TASK) })
export type TestWaitJob = z.infer<typeof testWaitJobSchema>

/** The queue of that look, which every runner consumes. */
export const testWaitQueue: QueueDefinition<TestWaitJob> = {
  name: 'test-waits',
  parse: (value) => testWaitJobSchema.parse(value)
}

/** The look at who stopped half way in the first setup or in the second guide, to remind them in Telegram (task 21.12). */
export const SETUP_REMINDER_TASK = { Look: 'look' } as const

export const setupReminderJobSchema = z.object({ task: z.enum(SETUP_REMINDER_TASK) })
export type SetupReminderJob = z.infer<typeof setupReminderJobSchema>

/** The queue of that look, which every runner consumes. */
export const setupReminderQueue: QueueDefinition<SetupReminderJob> = {
  name: 'setup-reminders',
  parse: (value) => setupReminderJobSchema.parse(value)
}
