import { type AdminDiscount, DISCOUNT_KIND, type PlanPeriod, PROMO_KIND } from '@quaerentor/contracts'
import { discountOf, type PromoRule } from './promo-rules.js'

/** The discount a subscription runs under, as the admins' page reads it, with what it takes off each discounted payment (for the next payment and the income). */
export interface HeldDiscount extends AdminDiscount {
  readonly offCents: number
}

/** A promo code that a subscription's checkout used, as far as its discount goes. */
export interface UsedPromo extends PromoRule {
  readonly code: string
}

const KIND_OF = {
  [PROMO_KIND.Percent]: DISCOUNT_KIND.Percent,
  [PROMO_KIND.Amount]: DISCOUNT_KIND.Amount,
  [PROMO_KIND.Months]: DISCOUNT_KIND.FreeMonths
} as const

/**
 * The discount that the code a subscription was bought with still takes off, given the price it holds and how many payments it has made since the
 * checkout: none once the discounted payments are all made (the first one, the months, or the number of payments the code lasts for), and none when the
 * price leaves nothing to take off. A code that lasts for every payment always runs.
 */
export function runningDiscount(
  promo: UsedPromo,
  period: PlanPeriod,
  priceCents: number,
  paidSince: number
): HeldDiscount | null {
  const { offCents, payments } = discountOf(promo, period, priceCents)
  const paymentsLeft = payments === null ? null : payments - paidSince
  if (offCents <= 0 || (paymentsLeft !== null && paymentsLeft <= 0)) return null
  return { code: promo.code, kind: KIND_OF[promo.kind], value: promo.value, paymentsLeft, offCents }
}
