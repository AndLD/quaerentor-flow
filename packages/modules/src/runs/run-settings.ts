import { z } from 'zod'
import type { RunSettings } from './application/runs.js'

/** The environment values of the runs, which the API and the runner both read. */
export const runSettingsEnvironment = {
  /** A bot whose scheduled runs fail this many times in a row is paused. */
  PAUSE_AFTER_FAILED_RUNS: z.coerce.number().int().positive().default(3)
}

export const runSettingsOf = (environment: { readonly PAUSE_AFTER_FAILED_RUNS: number }): RunSettings => ({
  pauseAfterFailures: environment.PAUSE_AFTER_FAILED_RUNS
})
