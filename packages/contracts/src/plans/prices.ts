import { z } from 'zod'

// The prices of the plans as the website shows them (task 17.2); a file of its own so that the limits and the catalog can both import it.

/** What a plan is paid for: a month or a year (a year costs 50% of twelve months unless an admin sets another price). */
export const PLAN_PERIOD = { Month: 'month', Year: 'year' } as const

export const planPeriodSchema = z.enum([PLAN_PERIOD.Month, PLAN_PERIOD.Year])

export type PlanPeriod = z.infer<typeof planPeriodSchema>

/** Prices are set and paid in USD, the tax included (billing, Payments); no other currency is taken. */
export const PRICE_CURRENCY = 'USD'

/** The lowest price the gateway sells a plan at, in cents ($1.00): it refuses less (task 17.1), so a lower one is refused here with the reason and not by the gateway. */
export const LOWEST_PRICE_CENTS = 100

/** The dearest price an admin may set, in cents ($10,000), so that a slip of a zero is refused. */
export const MOST_PRICE_CENTS = 1_000_000

export const amountCents = z
  .number()
  .int('must be a whole number of cents')
  .min(LOWEST_PRICE_CENTS, `must be at least ${String(LOWEST_PRICE_CENTS)} cents`)
  .max(MOST_PRICE_CENTS, `must be at most ${String(MOST_PRICE_CENTS)} cents`)

/** A price as the website shows it: the amount of a period in cents, and the currency. */
export const publicPriceSchema = z.strictObject({ amountCents, currency: z.literal(PRICE_CURRENCY) })

export type PublicPrice = z.infer<typeof publicPriceSchema>

/** The prices of a plan that the website shows: nothing for a period the plan has no price for (the free plan has none). */
export const publicPricesSchema = z.strictObject({
  month: publicPriceSchema.nullable(),
  year: publicPriceSchema.nullable()
})

/** A plan of a period with the price of a month of that plan, which orders the plans by size. */
export interface SizedPlan {
  readonly monthCents: number
  readonly period: PlanPeriod
}

/**
 * Whether a change goes to a bigger plan, which begins at once with the difference paid (billing, Payments): a plan whose month costs more, or the
 * same plan for a year instead of a month. Anything else is smaller and waits for the end of the paid period. The API decides by it, and the
 * cabinet's page says by it, before the press, what is charged now (task 17.7).
 */
export function isBigger(from: SizedPlan, to: SizedPlan): boolean {
  if (to.monthCents !== from.monthCents) return to.monthCents > from.monthCents
  return from.period === PLAN_PERIOD.Month && to.period === PLAN_PERIOD.Year
}

/** The months of a year, by which a yearly price is sized against a monthly one. */
export const MONTHS_OF_A_YEAR = 12

/** The price of a month of a plan: its monthly price, else a twelfth of its yearly one; nothing for a plan with neither. */
export function monthCentsOf(prices: { month: number | null; year: number | null }): number {
  if (prices.month !== null) return prices.month
  return prices.year === null ? 0 : prices.year / MONTHS_OF_A_YEAR
}
