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

/** The store of a subscription that the cards of the change and the cancellation act on: the user's own, or an admin's test one (task 17.15). */
export type BillingStoreOfCard = 'live' | 'test'

/** A price of a plan for a period, as a list of plans or the page of test payments has it. */
export interface PlanPrice {
  readonly planId: string
  readonly period: PlanPeriod
  readonly amountCents: number
}

/** The price of a month of a plan of the list: its monthly price, else a twelfth of its yearly one; nothing for a plan that is not in the list. */
function monthCentsOfPlan(prices: readonly PlanPrice[], planId: string): number | null {
  const of = (period: PlanPeriod): number | null =>
    prices.find((price) => price.planId === planId && price.period === period)?.amountCents ?? null
  if (!prices.some((price) => price.planId === planId)) return null
  return monthCentsOf({ month: of(PLAN_PERIOD.Month), year: of(PLAN_PERIOD.Year) })
}

/** Every price of the paid plans of the list, each period it has one for. */
export const pricesOf = (plans: Plans): PlanPrice[] =>
  plans.plans.flatMap((plan) =>
    PERIODS.flatMap((period) => {
      const price = plan.prices[period]
      return price === null ? [] : [{ planId: plan.id, period, amountCents: price.amountCents }]
    })
  )

/**
 * The plans a subscription may be changed to (task 17.7): every paid plan of the list, each period it has a price for, but the one held. Which is
 * bigger is the API's own rule (`isBigger`, of the contracts). A bigger one is offered only while buying is open for the user, since the API refuses it
 * otherwise; a smaller one always.
 */
export function choicesOf(plans: Plans, held: Subscription, buyingOpen: boolean): PlanChoice[] {
  return choicesAmong(pricesOf(plans), held, buyingOpen)
}

/** The same choices among a list of prices: the page of test payments offers its own (task 17.15). */
export function choicesAmong(prices: readonly PlanPrice[], held: Subscription, buyingOpen: boolean): PlanChoice[] {
  // A plan that an admin hid since is not in the list: its month is sized by the price the subscription pays
  const paid =
    held.period === PLAN_PERIOD.Month
      ? { month: held.price.amountCents, year: null }
      : { month: null, year: held.price.amountCents }
  const heldMonth = monthCentsOfPlan(prices, held.planId) ?? monthCentsOf(paid)
  const choices: PlanChoice[] = []
  for (const price of prices) {
    if (price.planId === CUSTOM_PLAN_ID || (price.planId === held.planId && price.period === held.period)) continue
    const month = monthCentsOfPlan(prices, price.planId) ?? 0
    const bigger = isBigger({ monthCents: heldMonth, period: held.period }, { monthCents: month, period: price.period })
    if (bigger && !buyingOpen) continue
    choices.push({ planId: price.planId, period: price.period, amountCents: price.amountCents, bigger })
  }
  return choices
}
