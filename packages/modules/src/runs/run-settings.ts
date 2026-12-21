import { z } from 'zod'
import type { RunSettings } from './application/runs.js'
import { DEFAULT_TEST_RUN_LIMITS } from './domain/test-runs.js'

/** The environment values of the runs, which the API and the runner both read. */
export const runSettingsEnvironment = {
  /** A bot whose scheduled runs fail this many times in a row is paused. */
  PAUSE_AFTER_FAILED_RUNS: z.coerce.number().int().positive().default(3),
  /** The limits of the test mode's runs (record 0013): of a user in all and in 24 hours, and of the whole service in 24 hours. */
  TEST_RUNS_PER_USER: z.coerce.number().int().positive().default(DEFAULT_TEST_RUN_LIMITS.perUser),
  TEST_RUNS_PER_USER_A_DAY: z.coerce.number().int().positive().default(DEFAULT_TEST_RUN_LIMITS.perUserADay),
  TEST_RUNS_A_DAY: z.coerce.number().int().positive().default(DEFAULT_TEST_RUN_LIMITS.serviceADay),
  /** The most a user may start in 24 hours, the failed ones too. */
  TEST_RUNS_STARTED_PER_USER_A_DAY: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_TEST_RUN_LIMITS.startedPerUserADay)
}

export const runSettingsOf = (environment: {
  readonly PAUSE_AFTER_FAILED_RUNS: number
  readonly TEST_RUNS_PER_USER: number
  readonly TEST_RUNS_PER_USER_A_DAY: number
  readonly TEST_RUNS_A_DAY: number
  readonly TEST_RUNS_STARTED_PER_USER_A_DAY: number
}): RunSettings => ({
  pauseAfterFailures: environment.PAUSE_AFTER_FAILED_RUNS,
  testRuns: {
    perUser: environment.TEST_RUNS_PER_USER,
    perUserADay: environment.TEST_RUNS_PER_USER_A_DAY,
    serviceADay: environment.TEST_RUNS_A_DAY,
    startedPerUserADay: environment.TEST_RUNS_STARTED_PER_USER_A_DAY
  }
})
