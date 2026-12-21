import { DEFAULT_RUNNER_GROUP, type QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'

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
  waiting: z.boolean()
})
export type TestMode = z.infer<typeof testModeSchema>

export const testResidenceSchema = z.object({ outside: z.boolean() })
export type TestResidenceAnswer = z.infer<typeof testResidenceSchema>

export const startTestRunSchema = z.object({
  /** The time zone of the browser, such as Europe/Kyiv; checked with the account's. */
  timeZone: z.string().min(1).max(64)
})
export type StartTestRun = z.infer<typeof startTestRunSchema>

export const testPostSchema = z.object({
  state: z.enum(TEST_POST_STATE),
  at: z.iso.datetime()
})
export type TestPost = z.infer<typeof testPostSchema>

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
