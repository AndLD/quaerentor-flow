import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import { type Limit, UNLIMITED } from '../domain/limit.js'
import { DEFAULT_PLAN, effectiveLimits, type LimitOverride, type Limits, planOf } from '../domain/plan.js'
import { rollingWindowStart, type Usage, usageOf } from '../domain/usage.js'
import type { LimitStore } from './limit-store.js'

/** The token of `UserLimits` among the providers. */
export const USER_LIMITS = Symbol('UserLimits')

/** Why an override was not saved. */
export const OVERRIDE_FAILURE = { NotFound: 'not-found', Invalid: 'invalid' } as const
export type OverrideFailure = (typeof OVERRIDE_FAILURE)[keyof typeof OVERRIDE_FAILURE]

/** A user's plan, with the id the pages show. */
export interface UserUsage extends Usage {
  readonly plan: string
}

/**
 * The facade of the plans module: the limits that hold for a user (their plan's, raised by their override), what they have used of them, and
 * the raising of a limit for one user by an admin.
 */
export class UserLimits {
  constructor(
    private readonly store: LimitStore,
    private readonly clock: Clock
  ) {}

  /** The limits that hold for a user; the default plan's for a user with no record. */
  async limitsOf(userId: string): Promise<Limits> {
    return (await this.recordLimits(userId)).limits
  }

  /** The most runs of the user's bots in the rolling 24 hours (the runs module's port). */
  async runsPer24Hours(userId: string): Promise<Limit> {
    return (await this.limitsOf(userId)).runsPer24Hours
  }

  async usageOf(userId: string): Promise<UserUsage> {
    const { plan, limits } = await this.recordLimits(userId)
    const [bots, runs] = await Promise.all([
      this.store.countBots(userId),
      this.store.countRuns(userId, rollingWindowStart(this.clock.now()))
    ])
    return { plan, ...usageOf(limits, bots, runs) }
  }

  /** What an admin raised for the user, each limit by its name; nothing for the ones left at the plan's. */
  async overrideOf(userId: string): Promise<LimitOverride> {
    return (await this.store.recordOf(userId))?.override ?? {}
  }

  /**
   * Raises limits for one user, replacing their override: a limit left out is the plan's again, so an empty override clears it. For the admin
   * area's pages (phase 13), which guard the call by permission.
   */
  async setOverride(userId: string, override: LimitOverride): Promise<Result<Limits, OverrideFailure>> {
    if (Object.values(override).some((value) => value !== UNLIMITED && !(Number.isSafeInteger(value) && value >= 0))) {
      return failed(OVERRIDE_FAILURE.Invalid)
    }
    if (!(await this.store.saveOverride(userId, override, this.clock.now()))) return failed(OVERRIDE_FAILURE.NotFound)
    return succeeded(await this.limitsOf(userId))
  }

  private async recordLimits(userId: string): Promise<{ plan: string; limits: Limits }> {
    const record = await this.store.recordOf(userId)
    const plan = record === null ? DEFAULT_PLAN : planOf(record.plan)
    return { plan, limits: effectiveLimits(plan, record?.override ?? {}) }
  }
}
