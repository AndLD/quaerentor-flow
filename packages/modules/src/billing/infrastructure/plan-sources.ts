import { PAYMENT_MODE, TRIAL_PLAN } from '@quaerentor/contracts'
import type { Prisma } from '../../generated/prisma/client.js'
import { PLAN } from '../../plans/index.js'
import { planSize, planToHold } from '../application/plan-rule.js'

type Transaction = Prisma.TransactionClient

/** A plan a user holds, and whether it comes from a test of the page of test payments (17.15): a test subscription or a test trial. */
export interface HeldPlan {
  readonly planId: string
  readonly test: boolean
}

/**
 * One source of the plans a user holds: the plans they hold from it at a time, in the transaction that writes the column. A new source (the trial
 * of 17.4) is one more function in `PLAN_SOURCES`, and nothing else changes.
 */
export type PlanSource = (transaction: Transaction, userId: string, at: Date) => Promise<readonly HeldPlan[]>

/**
 * The plans of the subscriptions at the gateway that hold a plan: every one but an ended one (17.3). A test subscription holds its plan the same,
 * for the admin who bought it alone (17.15).
 */
const subscriptionPlans: PlanSource = async (transaction, userId) => {
  const rows = await transaction.subscription.findMany({
    where: { userId, state: { not: 'ended' } },
    select: { planId: true, mode: true }
  })
  return rows.map(({ planId, mode }) => ({ planId, test: mode === PAYMENT_MODE.Test }))
}

/** The plan an admin gave, while it is in force: not taken back, not replaced, and its end, if any, not come (17.6). */
const givenPlans: PlanSource = async (transaction, userId, at) => {
  const rows = await transaction.planGrant.findMany({
    where: { userId, endedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: at } }] },
    select: { planId: true }
  })
  return rows.map(({ planId }) => ({ planId, test: false }))
}

/** The plan a trial gives while it runs: not ended, and its end not come (17.4). A trial of an admin's own try (`test`) holds it the same. */
const trialPlans: PlanSource = async (transaction, userId, at) => {
  const rows = await transaction.trial.findMany({
    where: { userId, endedAt: null, endsAt: { gt: at } },
    select: { kind: true }
  })
  return rows.map(({ kind }) => ({ planId: TRIAL_PLAN, test: kind === 'test' }))
}

/** Every source of the plans a user holds. */
export const PLAN_SOURCES: readonly PlanSource[] = [subscriptionPlans, givenPlans, trialPlans]

/**
 * Sets the plan of a user to what they hold now, by the rule of `planToHold`, and answers it. **The one place that writes the column `plan` of a
 * user**: every change of a source (an event of the gateway, a gift, a taking back, an end that came) calls it in its own transaction, after it
 * wrote. The user's record is locked first, so that two such changes at once read each other's sources and the later write is the right one.
 */
export async function followPlan(transaction: Transaction, userId: string, at: Date): Promise<string> {
  const [before] = await transaction.$queryRaw<
    { plan_without_tests: string }[]
  >`select plan_without_tests from users where id = ${userId}::uuid for update`
  const held = await heldPlans(transaction, userId, at)
  const plan = planToHold(held.map(({ planId }) => planId))
  // The plan without the tests is kept beside it: the page of test payments shows it, and a shrink is judged on it, so that a test's start, change
  // or end pauses nothing (17.15); what is paused follows the limits the account holds, the test's included
  const planWithoutTests = planToHold(held.filter(({ test }) => !test).map(({ planId }) => planId))
  await transaction.user.updateMany({ where: { id: userId }, data: { plan, planWithoutTests } })
  const from = before?.plan_without_tests
  if (from !== undefined && from !== PLAN.Custom && planSize(planWithoutTests) < planSize(from))
    await markShrink(transaction, userId, from, planWithoutTests, at)
  return plan
}

async function heldPlans(transaction: Transaction, userId: string, at: Date): Promise<HeldPlan[]> {
  const held: HeldPlan[] = []
  for (const source of PLAN_SOURCES) held.push(...(await source(transaction, userId, at)))
  return held
}

/**
 * **The one place every way a plan shrinks leads to** (task 17.9): a trial's end, a subscription that ended or went to a smaller plan, a given plan taken back
 * or ended, a refund all lower the plan here, so this notes it, in the same transaction, and `PlanChoices` turns the note into what is paused. A plan that
 * stays or grows writes nothing, so an account whose plan did not shrink is never touched, also not by the first start after a deployment.
 */
async function markShrink(
  transaction: Transaction,
  userId: string,
  fromPlan: string,
  toPlan: string,
  at: Date
): Promise<void> {
  await transaction.planChoice.upsert({
    where: { userId },
    create: { userId, fromPlan, toPlan, shrunkAt: at },
    // A later shrink over an earlier one that is still open applies again; what the user chose before stays
    update: { toPlan, shrunkAt: at, appliedAt: null }
  })
}
