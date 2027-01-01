import {
  CUSTOM_PLAN_ID,
  isBigger,
  monthCentsOf,
  PLAN_PERIOD,
  type PlanPeriod,
  type Plans,
  type Subscription
} from '@quaerentor/contracts'

/** A plan for a period that the subscription may be changed to, with its price and whether it is bigger (it begins at once) or smaller (it waits). */
export interface PlanChoice {
  readonly planId: string
  readonly period: PlanPeriod
  readonly amountCents: number
  readonly bigger: boolean
}

/** The key of a choice, for a radio button and a test. */
export const choiceKey = ({ planId, period }: { planId: string; period: PlanPeriod }): string => `${planId}/${period}`

const PERIODS: readonly PlanPeriod[] = [PLAN_PERIOD.Month, PLAN_PERIOD.Year]

/** The price of a month of a plan of the list: its monthly price, else a twelfth of its yearly one; nothing for a plan that is not in the list. */
function monthCentsOfPlan(plans: Plans, planId: string): number | null {
  const prices = plans.plans.find(({ id }) => id === planId)?.prices
  if (prices === undefined) return null
  return monthCentsOf({ month: prices.month?.amountCents ?? null, year: prices.year?.amountCents ?? null })
}

/**
 * The plans a subscription may be changed to (task 17.7): every paid plan of the list, each period it has a price for, but the one held. Which is
 * bigger is the API's own rule (`isBigger`, of the contracts). A bigger one is offered only while buying is open for the user, since the API refuses it
 * otherwise; a smaller one always.
 */
export function choicesOf(plans: Plans, held: Subscription, buyingOpen: boolean): PlanChoice[] {
  // A plan that an admin hid since is not in the list: its month is sized by the price the subscription pays
  const paid =
    held.period === PLAN_PERIOD.Month
      ? { month: held.price.amountCents, year: null }
      : { month: null, year: held.price.amountCents }
  const heldMonth = monthCentsOfPlan(plans, held.planId) ?? monthCentsOf(paid)
  const choices: PlanChoice[] = []
  for (const plan of plans.plans) {
    if (plan.id === CUSTOM_PLAN_ID) continue
    const month = monthCentsOfPlan(plans, plan.id) ?? 0
    for (const period of PERIODS) {
      const price = plan.prices[period]
      if (price === null || (plan.id === held.planId && period === held.period)) continue
      const bigger = isBigger({ monthCents: heldMonth, period: held.period }, { monthCents: month, period })
      if (bigger && !buyingOpen) continue
      choices.push({ planId: plan.id, period, amountCents: price.amountCents, bigger })
    }
  }
  return choices
}
