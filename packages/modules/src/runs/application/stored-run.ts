import type { PostBlock, ReviewRules, ReviewState, RunState, RunTrigger, SkipReason } from '@quaerentor/kernel'
import type { Stages } from '../domain/run-flow.js'
import type { TimeWindow } from '../domain/time-window.js'

/** What a user left of one destination's waiting post: its blocks, to be sent in place of the ones the run wrote. */
export interface ReviewEdit {
  readonly destinationId: string
  readonly blocks: readonly PostBlock[]
}

/** Where a run's post stands in its review (task 24.1), with the rules it was written under (task 24.4). */
export interface StoredReview extends ReviewRules {
  readonly state: ReviewState
  /** When the post expires; none for a post with no expiry. */
  readonly expiresAt?: Date
  /** Whether the user changed the text before publishing it. */
  readonly edited: boolean
  /** The user who published or discarded it; none for a post published at the end of its wait. */
  readonly decidedBy?: string
  readonly decidedAt?: Date
  /** The items of the dropped post were freed. */
  readonly itemsFreed: boolean
  /** When a post with no expiry is to be reminded of, and when it was. */
  readonly remindAt?: Date
  readonly remindedAt?: Date
  /** What the user left of each post, which the publishing stage applies before it sends. */
  readonly edits?: readonly ReviewEdit[]
}

/** A run as the store keeps it. */
export interface StoredRun {
  readonly id: string
  readonly botId: string
  /**
   * The bot's user now: whom a run's notices go to, and whose bot the run's lookups name. A bot that was handed over keeps its old runs counted to the
   * user who made them (the store's column), while this is the new owner (task 22.6).
   */
  readonly userId: string
  readonly botVersion: number
  /** The runner group the run started in: its stages' jobs go to that group's queues. */
  readonly runnerGroup: string
  readonly trigger: RunTrigger
  /** An admin asked for the run in the admin area, not the bot's user (I-131). */
  readonly byAdmin?: true
  /** The user who started it by hand: the bot's owner, or an editor of it; none for a scheduled run, an admin's, or one whose user's account is gone (task 22.1). */
  readonly startedBy?: string
  /** A test run that searches the web too, on the service's key of Tavily (task 21.8). */
  readonly wider?: true
  /** The destination a channel test sends its post to (task 21.14). */
  readonly destinationId?: string
  readonly state: RunState
  /** A post of the run reached a channel; known only for a run that a bot's list read (I-159). */
  readonly delivered?: true
  readonly skipReason?: SkipReason
  readonly timeWindow?: TimeWindow
  readonly stages: Stages
  /** Where the post stands in its review, for a run whose bot asked for one. */
  readonly review?: StoredReview
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** Why a run did not start. */
export const RUN_FAILURE = {
  NotFound: 'not-found',
  /** The runs of the rolling 24 hours are used up; the run is recorded as skipped. */
  Limit: 'limit',
  /** Another run of the bot is not finished; the run is recorded as skipped. */
  Running: 'running',
  /** As `Running`, but what is not finished is a preview, which its user is told by name; the run is recorded as skipped for `running`. */
  Previewing: 'previewing',
  /** A tick of the schedule found the bot paused: a pause stops the schedule alone. */
  Paused: 'paused',
  /** The bot's user is blocked: no run of theirs starts, by hand either. */
  Blocked: 'blocked',
  /** The bot's account waits for its erasure. */
  Deleting: 'deleting',
  /** The user's test runs in all are used up (record 0013); nothing is recorded. */
  TestRunsUsed: 'test-runs-used',
  /** The user's test runs of the rolling 24 hours are used up. */
  TestRunsToday: 'test-runs-today',
  /** The service's test runs of the rolling 24 hours are used up, or what is left of them is kept for newcomers. */
  TestServiceFull: 'test-service-full',
  /** The test runs of the rolling 24 hours from the request's network address are used up. */
  TestAddressUsed: 'test-address-used',
  /** A test post was asked for a channel that is off (task 21.14). */
  ChannelOff: 'channel-off',
  /** None of the bot's destinations is live, so a scheduled run or a run now would work for nobody (task 21.14); nothing is recorded. */
  NoLiveChannel: 'no-live-channel'
} as const
export type RunFailure = (typeof RUN_FAILURE)[keyof typeof RUN_FAILURE]

/** The refusals that leave a skipped run among the bot's runs, so that the refused press is not one that changed nothing. */
export const REFUSALS_KEPT_AS_SKIPPED: ReadonlySet<RunFailure> = new Set([
  RUN_FAILURE.Limit,
  RUN_FAILURE.Running,
  RUN_FAILURE.Previewing
])
