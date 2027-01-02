import { z } from 'zod'
import { limitsSchema } from './limits.js'
import { amountCents, PRICE_CURRENCY } from './prices.js'

// The plans of the service as a catalog (task 17.2, the product specification's "Plans and limits" and "Billing"): each plan's name, order and
// visibility, and the price of a month and of a year. A price is never edited: a change makes a new one, and a subscription keeps the price it was
// made at (Q29).

/** The longest name of a plan. */
export const MOST_PLAN_NAME = 40

/** A price as the admin area shows it, with the moment it began and whether the gateway knows it. */
export const adminPriceSchema = z.strictObject({
  id: z.uuid(),
  amountCents,
  currency: z.literal(PRICE_CURRENCY),
  since: z.iso.datetime(),
  /** Whether the gateway has made this price; a price made while no gateway is set waits for one. */
  atGateway: z.boolean()
})

export type AdminPrice = z.infer<typeof adminPriceSchema>

/** A plan of the catalog as the admin area shows it, hidden ones included. */
export const adminPlanSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  /** The place of the plan in the order the website shows, from 1. */
  position: z.number().int().min(1),
  visible: z.boolean(),
  /** Whether the plan has prices that an admin sets (Plus and Pro): neither the free plan nor the custom plan of "Contact sales" has one. */
  paid: z.boolean(),
  limits: limitsSchema,
  prices: z.strictObject({ month: adminPriceSchema.nullable(), year: adminPriceSchema.nullable() })
})

export type AdminPlan = z.infer<typeof adminPlanSchema>

/** The plans of the admin area, in the order the website shows them. */
export const adminPlansSchema = z.strictObject({ plans: z.array(adminPlanSchema) })

export type AdminPlans = z.infer<typeof adminPlansSchema>

/** The name and the visibility of a plan. */
export const changePlanSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, 'must not be empty')
    .max(MOST_PLAN_NAME, `must be at most ${String(MOST_PLAN_NAME)} characters`),
  visible: z.boolean()
})

export type ChangePlan = z.infer<typeof changePlanSchema>

/** The plans' new order: each id once, every plan of the catalog. */
export const planOrderSchema = z.strictObject({ ids: z.array(z.string()).min(1) })

export type PlanOrder = z.infer<typeof planOrderSchema>

/** The prices of a paid plan, in cents: a period left as it is makes no new price. */
export const setPlanPricesSchema = z.strictObject({ monthCents: amountCents, yearCents: amountCents })

export type SetPlanPrices = z.infer<typeof setPlanPricesSchema>

/** What a change of the catalog answers. */
export const planChangedSchema = z.strictObject({ plan: adminPlanSchema })

export type PlanChanged = z.infer<typeof planChangedSchema>

/** A year at half of twelve months, the price an admin is offered for a monthly price (Q29). */
export const suggestedYearCents = (monthCents: number): number => monthCents * 6
