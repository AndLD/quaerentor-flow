import type { Limit } from '@quaerentor/contracts'
import type { ReviewRules, RunStage, RunState, RunTrigger, SkipReason } from '@quaerentor/kernel'
import type { StageRecord } from '../domain/run-flow.js'
import type { TestRunLimits, TestUsage } from '../domain/test-runs.js'
import type { TimeWindow } from '../domain/time-window.js'
import type { CandidateRecord, JudgedCandidate, JudgedCandidateRecord, KeptHost } from './candidate-record.js'
import type { ReviewEdit, RunFailure, StoredRun } from './stored-run.js'

export interface StartRequest {
  readonly runId: string
  readonly botId: string
  readonly trigger: RunTrigger
  readonly at: Date
  /** The most runs the bot's user may have in the rolling 24 hours, read once the user's row is locked. */
  readonly limitOf: (userId: string) => Promise<Limit>
  /** The run's window, from the end of the last finished run's window and the bot's look-back limit. */
  readonly windowOf: (lastEnd: Date | null, lookBackHours: number) => TimeWindow
  /** The limits of a test run, which counts against these and not against `limitOf`. */
  readonly testLimits: TestRunLimits
  /** The keyed hash of the network address a test run was asked from, kept for a day to count its runs (record 0013). */
  readonly addressHash?: string
  readonly byAdmin?: true
  /** The user who started it by hand: the bot's owner, or an editor of it (task 22.1). */
  readonly startedBy?: string
  /** A test run that asks to search the web too: it does where a wider run is left, and searches the news alone where none is. */
  readonly wider?: true
  /** The destination a channel test sends its post to; the start is refused where the bot has none of that id, or it is off. */
  readonly destinationId?: string
  /**
   * The draft of the bot's settings is what a run takes where the bot has one (task 21.15): a test run, a preview and a channel test ask for
   * it. The run keeps what it took as a version of its own with a number below 0, so that it shows what it ran with whatever the draft becomes.
   */
  readonly draft?: true
}

/** A run started, or why not: a skipped run is recorded with its reason, a paused or missing bot records nothing. */
export type StartOutcome =
  | { readonly run: StoredRun }
  /** `opensAt` is when a test run's limit opens again, where one does */
  | { readonly refused: RunFailure; readonly run?: StoredRun; readonly opensAt?: Date }

export interface RunRepository {
  /**
   * Starts a run in one transaction that locks the user's row and then the bot's (record 0002, rule 1): the bot is active, no run of it is
   * unfinished, its user's runs of the 24 hours are under the limit; the run takes the bot's current version and its time window.
   */
  start(request: StartRequest): Promise<StartOutcome>
  find(runId: string): Promise<StoredRun | null>
  testUsage(userId: string, at: Date, limits: TestRunLimits): Promise<TestUsage>
  /** Sets where the window of a run that is searching begins: a test run that found too little looks further back. */
  lookBackTo(runId: string, from: Date): Promise<void>
  /** The unfinished runs not moved since `before`, the oldest first. */
  unfinishedBefore(before: Date): Promise<StoredRun[]>
  /** A bot's newest runs, newest first. */
  list(botId: string, limit: number): Promise<StoredRun[]>
  /** Moves a run from one of `from` to `to` and sets a stage's record; nothing when another worker moved it first (record 0002, rule 2). */
  move(
    runId: string,
    change: {
      readonly from: readonly RunState[]
      readonly to: RunState
      readonly stage: RunStage
      readonly record: StageRecord
      readonly at: Date
      /** The tries the stage must still have, so that of two workers that begin it at once only one does. */
      readonly attempts?: number
      /** Why a run that never began its work ends skipped (a queued run of a blocked user's bot). */
      readonly skipReason?: SkipReason
      /** A run that ends waiting for review: the review it starts, kept with the move in one transaction. */
      readonly review?: NewReview
    }
  ): Promise<StoredRun | null>
  /**
   * Decides the review of a run that waits, in one transaction with the move of the run: published (the run goes on to its publishing,
   * between the writing and the publishing stage) or discarded. Nothing when the review was decided first or its time is up: a post is decided once.
   */
  decideReview(runId: string, decision: ReviewDecision): Promise<StoredRun | null>
  /** The runs whose post waits and whose time is up, oldest first, at most `limit`: each is then settled by a decision of the wait. */
  dueReviews(at: Date, limit: number): Promise<StoredRun[]>
  /**
   * Claims the reminder of the posts with no expiry whose waiting time has gone by, once for each (the claim is a conditional update, so two
   * workers never take one post): the runs claimed.
   */
  claimReminders(at: Date, limit: number): Promise<StoredRun[]>
  /** Whether the user is blocked: none of their runs goes on. */
  isBlocked(userId: string): Promise<boolean>
  /** The states of a bot's newest scheduled runs that started, newest first. */
  newestScheduledStates(botId: string, count: number): Promise<RunState[]>
  /** How many candidates each scheduled run of a bot found, the newest first, of the runs created since `since` whose search is done. */
  foundOfScheduledRuns(botId: string, since: Date): Promise<number[]>
  /** Replaces a run's candidates, in their order: a stage tried again records them once. */
  replaceCandidates(runId: string, candidates: readonly CandidateRecord[]): Promise<void>
  candidatesOf(runId: string): Promise<JudgedCandidateRecord[]>
  /** Sets what became of a run's candidates, by their places. */
  judgeCandidates(runId: string, judged: readonly JudgedCandidate[]): Promise<void>
  /** Deletes the candidates of the finished runs created before the moment: how many it deleted. */
  deleteCandidatesBefore(cutoff: Date): Promise<number>
  /** The hosts whose items the selection kept in the recorded runs of a bot. */
  keptHosts(botId: string): Promise<KeptHost[]>
}

/** The review a run that ends waiting starts (task 24.4): the rules it was written under and the times they give. */
export interface NewReview extends ReviewRules {
  /** When the post expires; none for a post with no expiry. */
  readonly expiresAt?: Date
  /** When a post with no expiry is reminded of; none for a post that expires. */
  readonly remindAt?: Date
}

/**
 * What decides a waiting post (task 24.1): its user publishes or discards it, or its time comes to an end (task 24.4) and it is published by
 * itself (`publish-at-end`) or dropped (`expire`). A person's decision is refused once the time is up, the wait's after it, so the two never meet.
 */
export type ReviewDecision =
  | {
      readonly outcome: 'publish'
      readonly at: Date
      readonly by: string
      readonly edited: boolean
      readonly edits: readonly ReviewEdit[]
    }
  | { readonly outcome: 'discard'; readonly at: Date; readonly by: string }
  | { readonly outcome: 'publish-at-end'; readonly at: Date }
  | { readonly outcome: 'expire'; readonly at: Date }
