import {
  RUN_STATE,
  STAGE,
  STAGE_STATE,
  type RetryPolicy,
  type RunStage,
  type RunState,
  type StageState
} from '@quaerentor/kernel'

/** One stage of a run as its record keeps it. */
export interface StageRecord {
  readonly state: StageState
  readonly attempts: number
  readonly error?: string
  readonly startedAt?: string
  readonly finishedAt?: string
  /** Set while a test run waits for the model to answer again, so that its page can say so. */
  readonly busy?: boolean
  /** The sources that failed in the run; only the search stage's record has them. */
  readonly failedSources?: readonly { readonly sourceId: string; readonly reason: string }[]
  /** What the run's searches cost at the door, for each source that reads through the door and any other that cost anything (28.2): the searches asked, those left out and why, the refusals, the tries made again and the wait after them; only the search stage's record has it. */
  readonly outside?: readonly {
    readonly sourceId: string
    readonly searches: number
    readonly leftOut: number
    readonly reason: string
    readonly refused: number
    readonly triedAgain: number
    readonly waitedMs: number
  }[]
  /** How many links the option to leave out the media of Russia kept out of the search (I-94); only the search stage's record has it. */
  readonly leftOutOfRussia?: number
  /** The destinations whose footer line shows its fallback, and why; only the writing stage's record has them. */
  readonly footerFallbacks?: readonly { readonly destinationId: string; readonly reason: string }[]
  /** The job of the resend that holds a run in publishing again; only the publishing stage's record has it. */
  readonly resendJob?: string
  /** Set once that resend has written the post again, so that a later try of its job sends it as written. */
  readonly rewritten?: boolean
  /** Set once that resend has filled the fixed items again, so that a later try of its job sends no data request again. */
  readonly refilled?: boolean
  /** The version of the bot that the post was last written for again, by which every later resend sends it. */
  readonly postVersion?: number
}

export type Stages = Readonly<Record<RunStage, StageRecord>>

/** The stages of a run that has not started any. */
export const WAITING_STAGES: Stages = {
  [STAGE.Search]: { state: STAGE_STATE.Waiting, attempts: 0 },
  [STAGE.Writing]: { state: STAGE_STATE.Waiting, attempts: 0 },
  [STAGE.Publishing]: { state: STAGE_STATE.Waiting, attempts: 0 }
}

/** The run's state while each stage runs, and the state it holds before the stage begins (record 0002's state machine). */
export const STAGE_FLOW: Readonly<Record<RunStage, { readonly before: RunState; readonly during: RunState }>> = {
  [STAGE.Search]: { before: RUN_STATE.Queued, during: RUN_STATE.Searching },
  [STAGE.Writing]: { before: RUN_STATE.Searching, during: RUN_STATE.Writing },
  [STAGE.Publishing]: { before: RUN_STATE.Writing, during: RUN_STATE.Publishing }
}

/** The stage that runs while a run is in `state`; none for a queued or a finished run. */
export const stageOfState = (state: RunState): RunStage | undefined =>
  Object.values(STAGE)
    .filter((stage): stage is RunStage => stage !== STAGE.Runs)
    .find((stage) => STAGE_FLOW[stage].during === state)

/** A run between two stages not moved for this long, and held by no job, broke off: long enough for a job just sent to be held (I-107). */
export const BROKEN_AFTER_MS = 10 * 60_000

/**
 * A run in a stage not moved for this long, and held by no job, broke off. Longer than a stage works: a queue may give up a job whose runner
 * lost its lock while the stage still works.
 */
export const STAGE_BROKEN_AFTER_MS = 30 * 60_000

/** A run that stopped between two stages goes on only this soon after: later its news is old, and it fails. */
export const GO_ON_WITHIN_MS = 6 * 60 * 60_000

/** The stage that follows each one; the publishing ends the run. */
export const NEXT_STAGE: Readonly<Record<RunStage, RunStage | null>> = {
  [STAGE.Search]: STAGE.Writing,
  [STAGE.Writing]: STAGE.Publishing,
  [STAGE.Publishing]: null
}

/**
 * The waits before the later tries of the writing that failed for a passing reason (I-35): about 10 and 25 minutes after the first failure,
 * long enough for an overload of the language model to pass.
 */
export const WRITING_LATER_WAITS_MS: readonly number[] = [10 * 60_000, 15 * 60_000]

/**
 * The wait before the next later try of the writing, after `made` of them; none when they are spent or the try would start at or after the
 * bot's next scheduled run, whose slot it must not take.
 */
export function writingLaterWait(made: number, now: Date, nextRun: Date | null): number | undefined {
  const waitMs = WRITING_LATER_WAITS_MS[made]
  if (waitMs === undefined || (nextRun !== null && now.getTime() + waitMs >= nextRun.getTime())) return undefined
  return waitMs
}

/** The tries of each stage's job on a passing failure, and the first wait, which doubles; the writing names its own waits (record 0004). */
export const STAGE_RETRY: Readonly<Record<RunStage, RetryPolicy>> = {
  [STAGE.Search]: { attempts: 3, backoffMs: 30_000 },
  [STAGE.Writing]: { attempts: 1 + WRITING_LATER_WAITS_MS.length, backoffMs: 10 * 60_000 },
  [STAGE.Publishing]: { attempts: 4, backoffMs: 5_000 }
}

/**
 * The states a stage may end a run in: the writing may find nothing to publish, end a preview or leave its post waiting for review, the
 * publishing may reach no destination.
 */
export const FINAL_STATES: Readonly<Record<RunStage, readonly RunState[]>> = {
  [STAGE.Search]: [],
  [STAGE.Writing]: [RUN_STATE.Rejected, RUN_STATE.Previewed, RUN_STATE.AwaitingReview],
  [STAGE.Publishing]: [RUN_STATE.Published, RUN_STATE.NotDelivered, RUN_STATE.Rejected]
}

/** Whether a bot's newest scheduled runs, newest first, are `count` failures in a row: the bot is paused then. */
export const failedInARow = (newestFirst: readonly RunState[], count: number): boolean =>
  newestFirst.length >= count && newestFirst.slice(0, count).every((state) => state === RUN_STATE.Failed)
