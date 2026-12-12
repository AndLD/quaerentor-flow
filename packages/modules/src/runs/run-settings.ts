import { z } from 'zod'
import type { RunSettings } from './application/runs.js'

/** The environment values of the runs, which the API and the runner both read. */
export const runSettingsEnvironment = {
  /** The most runs of a user's bots in the rolling 24 hours, until the plans give it (12.4). */
  RUNS_PER_24_HOURS: z.coerce.number().int().positive().default(5),
  /** A bot whose scheduled runs fail this many times in a row is paused. */
  PAUSE_AFTER_FAILED_RUNS: z.coerce.number().int().positive().default(3)
}

export const runSettingsOf = (environment: {
  readonly RUNS_PER_24_HOURS: number
  readonly PAUSE_AFTER_FAILED_RUNS: number
}): RunSettings => ({ limit: environment.RUNS_PER_24_HOURS, pauseAfterFailures: environment.PAUSE_AFTER_FAILED_RUNS })
