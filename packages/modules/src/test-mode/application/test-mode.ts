import { API_KEY_PROVIDER, type TestMode as TestModeAnswer, TEST_RESIDENCE } from '@quaerentor/contracts'
import { type Clock, failed, type Result } from '@quaerentor/kernel'
import type { BotOwner } from '../../bots/index.js'
import type { Runs, StoredRun, TestRefusal } from '../../runs/index.js'
import type { ServiceKeyRoom } from '../../service-keys/index.js'
import { inRefusedRegion } from '../domain/europe.js'
import type { TestModeRepository } from './test-mode-repository.js'

/** Why the test mode gives no run, beside the refusals of a start. */
export const TEST_FAILURE = {
  /** The user has not said where they live. */
  ResidenceNeeded: 'residence-needed',
  /** The European Economic Area, Switzerland or the United Kingdom, by a time zone or the user's own word. */
  Region: 'region',
  /** No key of the service has room. */
  NoKeyRoom: 'no-key-room'
} as const
export type TestFailure = (typeof TEST_FAILURE)[keyof typeof TEST_FAILURE]

/** Why a test run did not start, and when the limit that refused it opens again. */
export type TestStartRefusal = TestRefusal | { readonly failure: TestFailure; readonly opensAt?: undefined }

/** The token of `TestMode` among the providers. */
export const TEST_MODE = Symbol('TestMode')

/**
 * The test mode (record 0013): who may run a test, and the start of one. The limits are the runs' own, counted under their locks; a service's
 * key with room is asked first, so that no search is paid for a run that cannot write.
 */
export class TestMode {
  constructor(
    private readonly repository: TestModeRepository,
    private readonly runs: Pick<Runs, 'test' | 'testUsage' | 'testLimits'>,
    private readonly keys: Pick<ServiceKeyRoom, 'hasRoom'>,
    private readonly clock: Clock
  ) {}

  async status(user: BotOwner): Promise<TestModeAnswer> {
    const [outside, usage, ready, waiting] = await Promise.all([
      this.repository.residenceOf(user.id),
      this.runs.testUsage(user.id),
      this.keys.hasRoom(API_KEY_PROVIDER.Gemini),
      this.repository.isWaiting(user.id)
    ])
    const { perUser, perUserADay } = this.runs.testLimits
    const left = Math.max(perUser - usage.used, 0)
    return {
      residence:
        outside === null ? TEST_RESIDENCE.Unanswered : outside ? TEST_RESIDENCE.Outside : TEST_RESIDENCE.Inside,
      regionRefused: inRefusedRegion(user.timeZone),
      ready,
      left,
      leftToday: Math.min(left, Math.max(perUserADay - usage.today, 0)),
      ...(usage.userOpensAt && { opensAt: usage.userOpensAt.toISOString() }),
      ...(usage.serviceOpensAt && { serviceOpensAt: usage.serviceOpensAt.toISOString() }),
      waiting
    }
  }

  /** Asks to be told by email when a test is possible. */
  waitFor(userId: string): Promise<void> {
    return this.repository.wait(userId, this.clock.now())
  }

  answer(userId: string, outside: boolean): Promise<void> {
    return this.repository.saveResidence(userId, outside, this.clock.now())
  }

  /** `timeZone` is the browser's; either it or the account's being of a refused country refuses, and so does the user's word. */
  async start(user: BotOwner, botId: string, timeZone: string): Promise<Result<StoredRun, TestStartRefusal>> {
    const outside = await this.repository.residenceOf(user.id)
    if (outside === null) return failed({ failure: TEST_FAILURE.ResidenceNeeded })
    if (!outside || inRefusedRegion(timeZone) || inRefusedRegion(user.timeZone)) {
      return failed({ failure: TEST_FAILURE.Region })
    }
    if (!(await this.keys.hasRoom(API_KEY_PROVIDER.Gemini))) return failed({ failure: TEST_FAILURE.NoKeyRoom })
    return this.runs.test(user, botId)
  }
}
