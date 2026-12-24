import { STAGE, type Stage } from './job-queue.js'

// The words of a run that the API's answers, the queues' payloads and the runs module share (record 0002, its state machine).

/** The states of a run; a run moves only forward, by a conditional update. */
export const RUN_STATE = {
  Queued: 'queued',
  Searching: 'searching',
  Writing: 'writing',
  Publishing: 'publishing',
  Published: 'published',
  /** The post is written and checked, and waits for its user to publish or discard it (task 24.1); the run has ended. */
  AwaitingReview: 'awaiting_review',
  /** The post that waited for review was discarded by its user: it is in no channel. */
  Discarded: 'discarded',
  /** The post that waited for review was not touched for 24 hours: it is never published. */
  Expired: 'expired',
  /** A preview whose posts are written; none is sent. */
  Previewed: 'previewed',
  /** The writing found nothing worth a post. */
  Rejected: 'rejected',
  /** The post reached none of its destinations. */
  NotDelivered: 'not_delivered',
  Failed: 'failed',
  Cleared: 'cleared',
  /** Refused at its start: over the limit, while another run of the bot ran, or for a paused bot. */
  Skipped: 'skipped'
} as const
export type RunState = (typeof RUN_STATE)[keyof typeof RUN_STATE]

/** The states a run ends in. */
export const FINISHED_RUN_STATES: readonly RunState[] = [
  RUN_STATE.Published,
  RUN_STATE.AwaitingReview,
  RUN_STATE.Discarded,
  RUN_STATE.Expired,
  RUN_STATE.Previewed,
  RUN_STATE.Rejected,
  RUN_STATE.NotDelivered,
  RUN_STATE.Failed,
  RUN_STATE.Cleared,
  RUN_STATE.Skipped
]

/** Where a run's post stands in its review (task 24.1): it waits, then is published, discarded or expires; only a waiting one changes. */
export const REVIEW_STATE = {
  Waiting: 'waiting',
  Published: 'published',
  Discarded: 'discarded',
  Expired: 'expired'
} as const
export type ReviewState = (typeof REVIEW_STATE)[keyof typeof REVIEW_STATE]

/** The time a post waits for review that a bot's user may set (task 24.4), in hours: from an hour to a week, a day unless set. */
export const REVIEW_WAIT_HOURS = { Min: 1, Max: 168, Default: 24 } as const
const HOUR_MS = 60 * 60_000

/** What happens to a post at the end of its wait: it is dropped, or published by itself. */
export const REVIEW_AT_END = { Drop: 'drop', Publish: 'publish' } as const
export type ReviewAtEnd = (typeof REVIEW_AT_END)[keyof typeof REVIEW_AT_END]

/**
 * The rules a bot's post waits for review under (task 24.4), taken from the bot's configuration when the post is written and kept with it.
 * With no expiry a post waits until its user decides, and `waitHours` is the time after which the user is reminded once.
 */
export interface ReviewRules {
  readonly waitHours: number
  readonly noExpiry: boolean
  readonly atEnd: ReviewAtEnd
  /** Whether the items of a post that is dropped are freed, so that a later run may take them again. */
  readonly freeItems: boolean
}

/** What every bot had before the rules could be set: a day, then the post is dropped and its items stay taken. */
export const DEFAULT_REVIEW_RULES: ReviewRules = {
  waitHours: REVIEW_WAIT_HOURS.Default,
  noExpiry: false,
  atEnd: REVIEW_AT_END.Drop,
  freeItems: false
}

/** Why a set of rules does not fit together; nothing when it does. */
export const REVIEW_RULE_PROBLEM = {
  NoExpiryHasNoEnd: 'a post with no expiry has no end to publish at',
  NoExpiryFreesNothing: 'a post with no expiry is never dropped, so there is nothing to free',
  PublishedIsNotFreed: 'the items of a post that is published at the end are not freed'
} as const

export function reviewRuleProblem(rules: Pick<ReviewRules, 'noExpiry' | 'atEnd' | 'freeItems'>): string | undefined {
  if (rules.noExpiry && rules.atEnd === REVIEW_AT_END.Publish) return REVIEW_RULE_PROBLEM.NoExpiryHasNoEnd
  if (rules.noExpiry && rules.freeItems) return REVIEW_RULE_PROBLEM.NoExpiryFreesNothing
  if (rules.atEnd === REVIEW_AT_END.Publish && rules.freeItems) return REVIEW_RULE_PROBLEM.PublishedIsNotFreed
  return undefined
}

/** When a post written at `at` expires, or when its user is reminded of it: the rules' waiting time on. */
export function reviewWaitEnds(at: Date, waitHours: number): Date {
  return new Date(at.getTime() + waitHours * HOUR_MS)
}

/**
 * What started a run. All but a test run count against the plan's limit of runs in 24 hours; a test run is made on the service's keys and has
 * limits of its own (record 0013).
 */
export const RUN_TRIGGER = {
  Scheduled: 'scheduled',
  Manual: 'manual',
  Preview: 'preview',
  Test: 'test',
  /** A post sent to one test channel of a bot by its user's press (task 21.14): a run on the user's own key that takes no item. */
  ChannelTest: 'channel_test'
} as const
export type RunTrigger = (typeof RUN_TRIGGER)[keyof typeof RUN_TRIGGER]

/**
 * **The last run of a bot**, as the bots library shows it (tasks 25.3 and 25.4): the newest run that the bot made for real, by its schedule or
 * started by hand, and that has finished. A preview, a test run and a channel test are never one, and a run that was refused at its start did
 * not run at all.
 */
export const LAST_RUN_TRIGGERS: readonly RunTrigger[] = [RUN_TRIGGER.Scheduled, RUN_TRIGGER.Manual]
export const LAST_RUN_STATES: readonly RunState[] = FINISHED_RUN_STATES.filter((state) => state !== RUN_STATE.Skipped)

/**
 * The triggers of a run that takes no item and is not one of the bot's posts: a preview and a test run only show their post, a channel test
 * sends it to one test channel, so that the next scheduled run still publishes the same items in the live channels.
 */
export const UNPUBLISHED_TRIGGERS: readonly RunTrigger[] = [
  RUN_TRIGGER.Preview,
  RUN_TRIGGER.Test,
  RUN_TRIGGER.ChannelTest
]

/** Whether a run publishes for good, taking its items: a preview, a test run and a channel test do not. */
export const publishes = (trigger: RunTrigger): boolean => !UNPUBLISHED_TRIGGERS.includes(trigger)

/** Whether a run goes through the publishing stage: the runs that publish, and a channel test, which sends its post to one channel. */
export const sendsPost = (trigger: RunTrigger): boolean => publishes(trigger) || trigger === RUN_TRIGGER.ChannelTest

/** Why a run was skipped at its start. */
export const SKIP_REASON = {
  Limit: 'limit',
  Running: 'running',
  Paused: 'paused',
  /** A test run whose topics are not served (record 0013); it counts against none of the test mode's limits. */
  TopicRefused: 'topic',
  /** A test run whose topics could not be judged: the user's judgements of the day are used up. */
  JudgementsUsed: 'judgements',
  /** A test run that the model's provider blocked while it was writing: it spent the service's keys, so it counts among the runs started. */
  ProviderBlocked: 'provider',
  /** A test run of a user an admin closed the test mode for since it was asked. */
  TestClosed: 'closed',
  /** A run whose only destination is the digest, which cannot go out: the service's Telegram bot is refused, or no private chat is joined. */
  DigestUnavailable: 'digest'
} as const
export type SkipReason = (typeof SKIP_REASON)[keyof typeof SKIP_REASON]

/** The state of one stage of a run. */
export const STAGE_STATE = { Waiting: 'waiting', Running: 'running', Done: 'done', Failed: 'failed' } as const
export type StageState = (typeof STAGE_STATE)[keyof typeof STAGE_STATE]

/** The stages a run moves through, in order. */
export const RUN_STAGES = [STAGE.Search, STAGE.Writing, STAGE.Publishing] as const
export type RunStage = Exclude<Stage, typeof STAGE.Runs>

/** What became of a candidate of a run (0.1.0's issue I-11): the stage that judged it last. */
export const CANDIDATE_FATE = {
  /** No stage judged it: the run ended before the links were matched. */
  Found: 'found',
  /** Dropped, as another candidate of the run or a story the bot took before has its link. */
  SameLink: 'same_link',
  /** About the subject of an excluding group. */
  Excluded: 'excluded',
  /** Outside the bot's description, or about none of its topics. */
  OutOfScope: 'out_of_scope',
  /** The model's answer gave no judgement of it. */
  Unjudged: 'unjudged',
  /** Kept by the selection, and the run ended before the grouping by event judged it. */
  Kept: 'kept',
  /** Kept by the selection, and dropped as an event that another candidate or a story taken before reports. */
  SameEvent: 'same_event',
  /** A story of the run. */
  Taken: 'taken'
} as const
export type CandidateFate = (typeof CANDIDATE_FATE)[keyof typeof CANDIDATE_FATE]

/** Where a run's post stands in one of its destinations. */
export const DELIVERY_STATE = {
  Pending: 'pending',
  Delivered: 'delivered',
  /** Some of its messages went out, others did not: a resend sends the rest. */
  Partly: 'partly',
  /** None went out. */
  Failed: 'failed',
  Deleted: 'deleted'
} as const
export type DeliveryState = (typeof DELIVERY_STATE)[keyof typeof DELIVERY_STATE]
