import { failed, type Result, succeeded } from '@quaerentor/kernel'

/** The token of `UserPlans` among the providers. */
export const USER_PLANS = Symbol('UserPlans')

/** Where a user's plan is kept: the column of their record. */
export interface UserPlanStore {
  /** Sets the plan of a user; false when there is no such user. */
  set(userId: string, plan: string): Promise<boolean>
}

/** What tells whether a plan is one of the catalog. */
export interface KnownPlans {
  has(planId: string): Promise<boolean>
}

/** Why a plan was not given. */
export const USER_PLAN_FAILURE = { NoSuchPlan: 'no-such-plan', NoSuchUser: 'no-such-user' } as const
export type UserPlanFailure = (typeof USER_PLAN_FAILURE)[keyof typeof USER_PLAN_FAILURE]

/**
 * Gives a user a plan by hand (task 17.10): the custom plan of a customer of "Contact sales", or a paid plan for free. Only a plan of the catalog is
 * given, and the limits an admin raised for the user stay as they are. The payments of 17.3 hold what a paying subscriber has; this is the admin's own way.
 */
export class UserPlans {
  constructor(
    private readonly store: UserPlanStore,
    private readonly plans: KnownPlans
  ) {}

  async give(userId: string, plan: string): Promise<Result<string, UserPlanFailure>> {
    if (!(await this.plans.has(plan))) return failed(USER_PLAN_FAILURE.NoSuchPlan)
    if (!(await this.store.set(userId, plan))) return failed(USER_PLAN_FAILURE.NoSuchUser)
    return succeeded(plan)
  }
}
