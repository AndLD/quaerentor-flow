import { PAYMENT_MODE, TRIAL_PLAN } from '@quaerentor/contracts'
import type { Prisma } from '../../generated/prisma/client.js'
import { planToHold } from '../application/plan-rule.js'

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
  await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
  const held = await heldPlans(transaction, userId, at)
  const plan = planToHold(held.map(({ planId }) => planId))
  await transaction.user.updateMany({ where: { id: userId }, data: { plan } })
  return plan
}

async function heldPlans(transaction: Transaction, userId: string, at: Date): Promise<HeldPlan[]> {
  const held: HeldPlan[] = []
  for (const source of PLAN_SOURCES) held.push(...(await source(transaction, userId, at)))
  return held
}

/** The plan a user holds without their tests (17.15), by the same rule: the plan they are back on when their tests end. Nothing is written. */
export async function planWithoutTests(transaction: Transaction, userId: string, at: Date): Promise<string> {
  const held = await heldPlans(transaction, userId, at)
  return planToHold(held.filter(({ test }) => !test).map(({ planId }) => planId))
}
