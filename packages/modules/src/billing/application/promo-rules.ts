import {
  LOWEST_PRICE_CENTS,
  LONGEST_PROMO_CODE,
  MOST_FREE_MONTHS,
  PLAN_PERIOD,
  type PlanPeriod,
  PROMO_CODE_PATTERN,
  PROMO_KIND,
  PROMO_SPAN,
  PROMO_STATE,
  type PromoKind,
  type PromoSpan,
  type PromoState,
  SHORTEST_PROMO_CODE
} from '@quaerentor/contracts'

/** The months of a year: a free month of a yearly plan takes this share of the year's price off. */
const MONTHS_OF_A_YEAR = 12

/** How long a checkout holds one of a code's uses while it waits for its payment; the gateway's discount of that checkout ends then too. */
export const PROMO_RESERVATION_MS = 60 * 60 * 1000

/** How long after the gateway's discount ends a checkout still holds its use: a payment made at the last moment may be confirmed late (a retried webhook). */
export const PROMO_HOLD_GRACE_MS = 15 * 60 * 1000

/** What a code does, and nothing else of it. */
export interface PromoRule {
  readonly kind: PromoKind
  /** A percent, cents off, or free months, by the kind. */
  readonly value: number
  readonly span: PromoSpan
  /** The number of payments, for the span `payments` only. */
  readonly payments: number | null
}

/** A promo code as the store keeps it. */
export interface StoredPromoCode extends PromoRule {
  readonly id: string
  /** In capitals. */
  readonly code: string
  readonly expiresAt: Date | null
  /** Nothing: no limit. */
  readonly maxUses: number | null
  readonly active: boolean
  readonly note: string
  readonly createdAt: Date
  readonly createdBy: { readonly id: string; readonly email: string | null } | null
}

/**
 * A code as it is kept, from what a person typed: trimmed and in capitals. Nothing for what cannot be a code (too short or long, or made of other
 * characters), which is the same as a code that does not exist.
 */
export function normalizeCode(text: string): string | null {
  const code = text.trim().toUpperCase()
  const fits = code.length >= SHORTEST_PROMO_CODE && code.length <= LONGEST_PROMO_CODE && PROMO_CODE_PATTERN.test(code)
  return fits ? code : null
}

/** The state of a code now, given how many times payments have used it: switched off first, then expired, then used up. */
export function stateOf(
  code: Pick<StoredPromoCode, 'active' | 'expiresAt' | 'maxUses'>,
  now: Date,
  uses: number
): PromoState {
  if (!code.active) return PROMO_STATE.Disabled
  if (code.expiresAt !== null && code.expiresAt.getTime() <= now.getTime()) return PROMO_STATE.Expired
  if (code.maxUses !== null && uses >= code.maxUses) return PROMO_STATE.UsedUp
  return PROMO_STATE.Active
}

/** How many payments the discount of a code lasts for a plan of a period; nothing for every one. */
export function paymentsOf(rule: PromoRule, period: PlanPeriod): number | null {
  if (rule.kind === PROMO_KIND.Months) return period === PLAN_PERIOD.Month ? rule.value : 1
  if (rule.span === PROMO_SPAN.Forever) return null
  return rule.span === PROMO_SPAN.Payments ? (rule.payments ?? 1) : 1
}

/** What a code does to the price of a plan, as the buyer is told and as the gateway is asked. */
export interface Discounted {
  readonly priceCents: number
  /** What each discounted payment costs. */
  readonly payCents: number
  /** What comes off each discounted payment. */
  readonly offCents: number
  /** The number of discounted payments; nothing for every one. */
  readonly payments: number | null
  /** The discount was cut so that the payment is not below the lowest the gateway takes. */
  readonly cut: boolean
}

/**
 * What a code does to a price for a period. A percent takes that share off; an amount takes cents off, never more than the price; free months take
 * the whole price off the first months of a monthly plan, and a yearly plan's first year that share of twelve months. A payment is never lowered
 * below `lowestCents`, the lowest the gateway takes (Creem: $1.00): the discount is cut there, `cut` says so, and the buyer is told that price. Every
 * amount is in whole cents, worked out here, so that the gateway charges exactly what was shown.
 */
export function discountOf(
  rule: PromoRule,
  period: PlanPeriod,
  priceCents: number,
  lowestCents: number = LOWEST_PRICE_CENTS
): Discounted {
  const wanted = wantedOff(rule, period, priceCents)
  const lowest = Math.min(lowestCents, priceCents)
  const cut = priceCents - wanted < lowest
  const offCents = cut ? priceCents - lowest : wanted
  return { priceCents, payCents: priceCents - offCents, offCents, payments: paymentsOf(rule, period), cut }
}

function wantedOff(rule: PromoRule, period: PlanPeriod, priceCents: number): number {
  switch (rule.kind) {
    case PROMO_KIND.Percent:
      return Math.round((priceCents * rule.value) / 100)
    case PROMO_KIND.Amount:
      return Math.min(rule.value, priceCents)
    case PROMO_KIND.Months:
      return period === PLAN_PERIOD.Month
        ? priceCents
        : Math.round((priceCents * Math.min(rule.value, MOST_FREE_MONTHS, MONTHS_OF_A_YEAR)) / MONTHS_OF_A_YEAR)
  }
}

/** The end of the discount of a code used from a time, for a plan of a period: nothing when it lasts for every payment. */
export function discountEnd(rule: PromoRule, period: PlanPeriod, from: Date): Date | null {
  const payments = paymentsOf(rule, period)
  if (payments === null) return null
  const end = new Date(from)
  end.setUTCMonth(end.getUTCMonth() + payments * (period === PLAN_PERIOD.Month ? 1 : MONTHS_OF_A_YEAR))
  return end
}
