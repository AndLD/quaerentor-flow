import type { RunState, RunTrigger } from '@quaerentor/kernel'

/** The token of `RunEraser` among the providers. */
export const RUN_ERASER = Symbol('RunEraser')

/** What a run left, as an admin is shown it before it is cleared, and what the store counts of it. */
export interface RunToErase {
  readonly runId: string
  readonly botId: string
  readonly state: RunState
  readonly trigger: RunTrigger
  readonly createdAt: Date
  /** Whether no run of the bot started after it. */
  readonly isNewest: boolean
  /** The candidates the run recorded, and the stories (items) it took. */
  readonly candidates: number
  readonly items: number
  /** The domains of the outlets the run added: those whose use by the bot goes, and those that stay. */
  readonly outlets: { readonly goes: readonly string[]; readonly stays: readonly string[] }
}

/** What the transaction deleted. */
export interface ErasedRun {
  readonly posts: number
  readonly deliveries: number
  readonly fixedItems: number
  readonly items: number
  readonly candidates: number
  readonly outlets: { readonly removed: number; readonly kept: number }
}

/** The tables that still hold an id after the deletion; none means nothing is left of the run. */
export type LeftOfRun = readonly string[]

export type EraseOutcome =
  /** Everything with the run's id is deleted, and the store was asked what is left. */
  | { readonly erased: ErasedRun; readonly left: LeftOfRun }
  /** The run, or a run of its bot, works: nothing was deleted. */
  | { readonly refused: 'running' }
  /** There is no such run: already cleared, or never there. */
  | { readonly refused: 'not-found' }

/**
 * The store of what a run left (task 13.4): reads it for the admin who is shown the run, and deletes it all in one transaction, or none.
 * `minKeptRuns` is the bot's rule of when its runs add an outlet: an outlet that the other runs alone would have added stays.
 */
export interface RunEraser {
  read(runId: string, minKeptRuns: number): Promise<RunToErase | null>
  /** Whether a run of the run's bot works: the clearing then takes no message down, since the store would refuse it after. */
  busy(runId: string): Promise<boolean>
  erase(runId: string, minKeptRuns: number): Promise<EraseOutcome>
  /**
   * Empties what the previews, the test runs and the channel tests created before `before` left of their posts (I-128): the text of each post, and the
   * candidates and fixed items of the run, which hold the news it took. The run and the empty post stay, marked with `at`, since the
   * limits count the runs. How many posts it emptied.
   */
  emptyUnpublishedBefore(before: Date, at: Date): Promise<number>
}
