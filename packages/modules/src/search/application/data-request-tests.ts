import type { Limit } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import type { DataRequests, DataRequestSpec } from './data-requests.js'
import type { DataRequestAnswer } from './guarded-fetcher.js'

/** Why a test of a data request was not sent. */
export const DATA_REQUEST_TEST_FAILURE = {
  /** The user has sent as many tests as the day allows. */
  LimitReached: 'limit-reached'
} as const
export type DataRequestTestFailure = (typeof DATA_REQUEST_TEST_FAILURE)[keyof typeof DATA_REQUEST_TEST_FAILURE]

/** The tests a user sent, counted over a day. */
export interface DataRequestTestRepository {
  /** Records a test of `userId` at `at` when fewer than `limit` were sent since `since`, in one step that locks the user's row; whether it did. */
  take(userId: string, at: Date, since: Date, limit: Limit): Promise<boolean>
}

/** The token of `DataRequestTests` among the providers. */
export const DATA_REQUEST_TESTS = Symbol('DataRequestTests')

const DAY_MS = 24 * 60 * 60 * 1000

/** The tests of the editor that a user may send in 24 hours: their limit, which an admin may raise or make unlimited. */
export const testsPerDayOf =
  (limits: { limitsOf(userId: string): Promise<{ readonly dataRequestTestsPerDay: Limit }> }) =>
  async (userId: string): Promise<Limit> =>
    (await limits.limitsOf(userId)).dataRequestTestsPerDay

/**
 * The test of the editor of the requests (product: data requests): the request sent now, under the same guards as in a run, and counted
 * against a small daily limit of the user (the last 24 hours). The editor (12.14) shows the answer and the values its paths pick.
 */
export class DataRequestTests {
  constructor(
    private readonly requests: Pick<DataRequests, 'fetch'>,
    private readonly repository: DataRequestTestRepository,
    private readonly perDay: (userId: string) => Promise<Limit>,
    private readonly clock: Clock
  ) {}

  async test(userId: string, spec: DataRequestSpec): Promise<Result<DataRequestAnswer, DataRequestTestFailure>> {
    const now = this.clock.now()
    if (!(await this.repository.take(userId, now, new Date(now.getTime() - DAY_MS), await this.perDay(userId)))) {
      return failed(DATA_REQUEST_TEST_FAILURE.LimitReached)
    }
    return succeeded(await this.requests.fetch(spec))
  }
}
