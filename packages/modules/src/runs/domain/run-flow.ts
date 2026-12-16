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
  /** The job of the resend that holds a run in publishing again; only the publishing stage's record has it. */
  readonly resendJob?: string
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

/** The stage that follows each one; the publishing ends the run. */
export const NEXT_STAGE: Readonly<Record<RunStage, RunStage | null>> = {
  [STAGE.Search]: STAGE.Writing,
  [STAGE.Writing]: STAGE.Publishing,
  [STAGE.Publishing]: null
}

/** The tries of each stage's job on a passing failure, and the first wait, which doubles (record 0004). */
export const STAGE_RETRY: Readonly<Record<RunStage, RetryPolicy>> = {
  [STAGE.Search]: { attempts: 3, backoffMs: 30_000 },
  [STAGE.Writing]: { attempts: 3, backoffMs: 10 * 60_000 },
  [STAGE.Publishing]: { attempts: 4, backoffMs: 5_000 }
}

/** The states a stage may end a run in: the writing may find nothing to publish or end a preview, the publishing may reach no destination. */
export const FINAL_STATES: Readonly<Record<RunStage, readonly RunState[]>> = {
  [STAGE.Search]: [],
  [STAGE.Writing]: [RUN_STATE.Rejected, RUN_STATE.Previewed],
  [STAGE.Publishing]: [RUN_STATE.Published, RUN_STATE.NotDelivered]
}

/** Whether a bot's newest scheduled runs, newest first, are `count` failures in a row: the bot is paused then. */
export const failedInARow = (newestFirst: readonly RunState[], count: number): boolean =>
  newestFirst.length >= count && newestFirst.slice(0, count).every((state) => state === RUN_STATE.Failed)
