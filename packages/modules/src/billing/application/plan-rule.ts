import { DEFAULT_PLAN, PLAN } from '../../plans/index.js'

// The rule of a user's plan (task 17.6), the only one: the plan of a user is the biggest of what they hold, else the Free plan. What a user holds
// comes from sources: a subscription at the gateway, a plan an admin gave, and the trial of 17.4 when it comes. Every writer of the column `plan` goes
// through `followPlan` (`infrastructure/plan-sources.ts`), which reads the sources and applies this rule, so that no source undoes another.

/**
 * The plans from the smallest to the biggest. The custom plan is the biggest: it is agreed with a customer and given by an admin, and what an admin
 * gave stays until it is taken back, so no subscription or trial takes it over. It gives what the Free plan gives, and the limits an admin raised for
 * that customer; so a user who pays is never given it (`PlanGrants`).
 */
const PLANS_BY_SIZE: readonly string[] = [PLAN.Free, PLAN.Plus, PLAN.Pro, PLAN.Custom]

/** The size of a plan, its place in `PLANS_BY_SIZE`; a plan the code does not know is the smallest, as its limits are those of the Free plan. */
export const planSize = (plan: string): number => Math.max(0, PLANS_BY_SIZE.indexOf(plan))

/** The plan a user is on, given the plans they hold from every source: the biggest, else the Free plan. */
export function planToHold(held: readonly string[]): string {
  return held.reduce<string>((biggest, plan) => (planSize(plan) > planSize(biggest) ? plan : biggest), DEFAULT_PLAN)
}

/**
 * Whether a plan that a user holds for nothing covers a plan they would pay for: the same or a smaller one. Paying for it would be paying for what is
 * free (billing, Payments), so a checkout or a bigger change of that size is refused.
 */
export const coversPlan = (given: string, paid: string): boolean => planSize(paid) <= planSize(given)
