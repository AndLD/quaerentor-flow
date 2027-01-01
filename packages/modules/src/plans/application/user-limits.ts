import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import type { Limit } from '../domain/limit.js'
import {
  DEFAULT_PLAN,
  PLAN,
  effectiveLimits,
  type LimitOverride,
  isLimitValue,
  isPaidPlan,
  type LimitName,
  type Limits,
  PLANS,
  type PlanId,
  planOf
} from '../domain/plan.js'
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

/** The limits of a plan that an admin set (task 13.14), read at each use; nothing for a plan whose limits stay the code's. */
export type StoredPlanLimits = (plan: PlanId) => Promise<Limits | undefined>

/** A plan with the limits it gives. */
export interface PlanWithLimits {
  readonly id: PlanId
  readonly limits: Limits
}

/**
 * The facade of the plans module: the limits that hold for a user (their plan's, raised by their override), what they have used of them, and
 * the raising of a limit for one user by an admin.
 */
export class UserLimits {
  constructor(
    private readonly store: LimitStore,
    private readonly clock: Clock,
    private readonly stored: StoredPlanLimits = () => Promise.resolve(undefined)
  ) {}

  /** The limits of a plan: those an admin set, else the code's. */
  async limitsOfPlan(plan: PlanId): Promise<Limits> {
    return (await this.stored(plan)) ?? PLANS[plan]
  }

  /** Every plan with the limits it gives now, but the custom plan, which gives what the free one does and is raised for each customer (task 17.10). */
  async plans(): Promise<PlanWithLimits[]> {
    return Promise.all(
      (Object.keys(PLANS) as PlanId[])
        .filter((id) => id !== PLAN.Custom)
        .map(async (id) => ({ id, limits: await this.limitsOfPlan(id) }))
    )
  }

  /** The limits that hold for a user; the default plan's for a user with no record. */
  async limitsOf(userId: string): Promise<Limits> {
    return (await this.recordLimits(userId)).limits
  }

  /** The most runs of the user's bots in the rolling 24 hours (the runs module's port). */
  async runsPer24Hours(userId: string): Promise<Limit> {
    return (await this.limitsOf(userId)).runsPer24Hours
  }

  /** Whether the user is on a paid plan: any plan but the free one (the bots library's review reads it, task 25.10). */
  async hasPaidPlan(userId: string): Promise<boolean> {
    const record = await this.store.recordOf(userId)
    return isPaidPlan(record === null ? DEFAULT_PLAN : planOf(record.plan))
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
    if (Object.entries(override).some(([name, value]) => !isLimitValue(name as LimitName, value))) {
      return failed(OVERRIDE_FAILURE.Invalid)
    }
    if (!(await this.store.saveOverride(userId, override, this.clock.now()))) return failed(OVERRIDE_FAILURE.NotFound)
    return succeeded(await this.limitsOf(userId))
  }

  private async recordLimits(userId: string): Promise<{ plan: string; limits: Limits }> {
    const record = await this.store.recordOf(userId)
    const plan = record === null ? DEFAULT_PLAN : planOf(record.plan)
    return { plan, limits: effectiveLimits(plan, record?.override ?? {}, await this.limitsOfPlan(plan)) }
  }
}
