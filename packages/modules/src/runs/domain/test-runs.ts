import type { TimeWindow } from './time-window.js'

const HOUR_MS = 60 * 60 * 1000

/** The limits of the test mode's runs (record 0013), each a value of configuration. */
export interface TestRunLimits {
  /** The most test runs of a user in all. */
  readonly perUser: number
  /** The most test runs of a user in the rolling 24 hours. */
  readonly perUserADay: number
  /** The most test runs of the whole service in the rolling 24 hours. */
  readonly serviceADay: number
  /**
   * The most test runs a user may start in the rolling 24 hours, the failed ones too: a failed run is none of the user's tries, and without
   * this one bot that fails every time would use up the service's day.
   */
  readonly startedPerUserADay: number
  /** The most test runs from one network address in the rolling 24 hours. */
  readonly perAddressADay: number
  /** Of the service's runs of a day, how many are kept for users who have seen no test post yet. */
  readonly keptForNewcomers: number
  /** The most judgements of a bot's topics for one user in the rolling 24 hours. */
  readonly judgementsPerUserADay: number
  /** The most bots one user has the model set up from a sentence in the rolling 24 hours (task 21.9). */
  readonly ideasPerUserADay: number
  /** The most such requests on the service's keys in the rolling 24 hours, of all users together. */
  readonly ideasADay: number
  /** The most test runs of a user, in all, that search the web with Tavily too, on the service's key (task 21.8). */
  readonly widerPerUser: number
  /** The most such runs of the whole service in the rolling 24 hours; the credits of a month are the cap of the service's key. */
  readonly widerADay: number
  /**
   * The part of every key of the service's cap that the bots of users an admin put on the service's keys never use, in hundredths (task 13.21):
   * it stays for the test runs of new users. 30 keeps 120 of a free key's 400 requests of a day, which serve the 15 runs kept for newcomers
   * (4 to 8 requests each) and a little over.
   */
  readonly keptForTestsPercent: number
}

/** What a user's test runs, and the service's, have used of the limits now. */
export interface TestUsage {
  /** The user's test runs that count, in all. */
  readonly used: number
  /** The user's test runs that count, in the rolling 24 hours. */
  readonly today: number
  /** When the user's next test run of the day opens; none while there is room. */
  readonly userOpensAt?: Date
  /** When the service's next test run of the day opens; none while there is room. */
  readonly serviceOpensAt?: Date
  /** The wider test runs the user may still start now: none where the user's are used up, or the service's of the day. */
  readonly widerLeft: number
}

export const DEFAULT_TEST_RUN_LIMITS: TestRunLimits = {
  perUser: 5,
  perUserADay: 3,
  serviceADay: 40,
  startedPerUserADay: 6,
  perAddressADay: 5,
  keptForNewcomers: 15,
  judgementsPerUserADay: 10,
  ideasPerUserADay: 10,
  ideasADay: 60,
  widerPerUser: 2,
  widerADay: 5,
  keptForTestsPercent: 30
}

/** The most searches a source may make in one test run over its windows, on the service's key; the first window is never cut. */
export const TEST_SEARCHES_PER_RUN = 9

/** How far back a test run looks, the first that finds enough: a day, then three, then a week (record 0013). */
export const TEST_LOOK_BACK_HOURS = [24, 72, 168] as const

/** Fewer candidates than this, and a test run looks further back, before any request of the model. */
export const TEST_ENOUGH_CANDIDATES = 3

/** The window of a test run: the `hours` before it started. It covers nothing, so the next run looks at the same items again. */
export const testWindow = (startedAt: Date, hours: number = TEST_LOOK_BACK_HOURS[0]): TimeWindow => ({
  from: new Date(startedAt.getTime() - hours * HOUR_MS),
  to: startedAt
})

/** The waits before the later tries of a test run's writing: an overloaded model is tried again within minutes, not hours (record 0013). */
export const TEST_WRITING_LATER_WAITS_MS: readonly number[] = [60_000, 3 * 60_000]

export const testWritingLaterWait = (made: number): number | undefined => TEST_WRITING_LATER_WAITS_MS[made]
