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
    .default(DEFAULT_TEST_RUN_LIMITS.startedPerUserADay),
  /** The most from one network address in 24 hours. */
  TEST_RUNS_PER_ADDRESS_A_DAY: z.coerce.number().int().positive().default(DEFAULT_TEST_RUN_LIMITS.perAddressADay),
  /** Of the service's runs of a day, how many are kept for users who have seen no test post yet. */
  TEST_RUNS_KEPT_FOR_NEWCOMERS: z.coerce.number().int().nonnegative().default(DEFAULT_TEST_RUN_LIMITS.keptForNewcomers),
  /** The most judgements of a bot's topics for one user in 24 hours. */
  TEST_JUDGEMENTS_PER_USER_A_DAY: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_TEST_RUN_LIMITS.judgementsPerUserADay),
  /** The most bots one user has set up from a sentence in 24 hours, and all users together on the service's keys. */
  BOT_IDEAS_PER_USER_A_DAY: z.coerce.number().int().positive().default(DEFAULT_TEST_RUN_LIMITS.ideasPerUserADay),
  BOT_IDEAS_A_DAY: z.coerce.number().int().positive().default(DEFAULT_TEST_RUN_LIMITS.ideasADay),
  /** The most test runs that search the web too: of a user in all, and of the whole service in 24 hours; none with 0. */
  TEST_WIDER_RUNS_PER_USER: z.coerce.number().int().nonnegative().default(DEFAULT_TEST_RUN_LIMITS.widerPerUser),
  TEST_WIDER_RUNS_A_DAY: z.coerce.number().int().nonnegative().default(DEFAULT_TEST_RUN_LIMITS.widerADay),
  /** The part of every service key's cap, in hundredths, kept for the test runs: the bots of users on the service's keys never use it (13.21). */
  TEST_KEYS_KEPT_PERCENT: z.coerce.number().int().min(0).max(100).default(DEFAULT_TEST_RUN_LIMITS.keptForTestsPercent)
}

export const runSettingsOf = (environment: {
  readonly PAUSE_AFTER_FAILED_RUNS: number
  readonly TEST_RUNS_PER_USER: number
  readonly TEST_RUNS_PER_USER_A_DAY: number
  readonly TEST_RUNS_A_DAY: number
  readonly TEST_RUNS_STARTED_PER_USER_A_DAY: number
  readonly TEST_RUNS_PER_ADDRESS_A_DAY: number
  readonly TEST_RUNS_KEPT_FOR_NEWCOMERS: number
  readonly TEST_JUDGEMENTS_PER_USER_A_DAY: number
  readonly BOT_IDEAS_PER_USER_A_DAY: number
  readonly BOT_IDEAS_A_DAY: number
  readonly TEST_WIDER_RUNS_PER_USER: number
  readonly TEST_WIDER_RUNS_A_DAY: number
  readonly TEST_KEYS_KEPT_PERCENT: number
}): RunSettings => ({
  pauseAfterFailures: environment.PAUSE_AFTER_FAILED_RUNS,
  testRuns: {
    perUser: environment.TEST_RUNS_PER_USER,
    perUserADay: environment.TEST_RUNS_PER_USER_A_DAY,
    serviceADay: environment.TEST_RUNS_A_DAY,
    startedPerUserADay: environment.TEST_RUNS_STARTED_PER_USER_A_DAY,
    perAddressADay: environment.TEST_RUNS_PER_ADDRESS_A_DAY,
    keptForNewcomers: environment.TEST_RUNS_KEPT_FOR_NEWCOMERS,
    judgementsPerUserADay: environment.TEST_JUDGEMENTS_PER_USER_A_DAY,
    ideasPerUserADay: environment.BOT_IDEAS_PER_USER_A_DAY,
    ideasADay: environment.BOT_IDEAS_A_DAY,
    widerPerUser: environment.TEST_WIDER_RUNS_PER_USER,
    widerADay: environment.TEST_WIDER_RUNS_A_DAY,
    keptForTestsPercent: environment.TEST_KEYS_KEPT_PERCENT
  }
})
