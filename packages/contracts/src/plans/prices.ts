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
