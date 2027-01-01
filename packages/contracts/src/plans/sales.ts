import { z } from 'zod'
import { emailSchema } from '../accounts/fields.js'

// The plan "Contact sales" (task 17.10, the product specification's "Plans and limits"): a visitor writes through a form, an admin reads the request,
// answers by email, and gives that customer a custom plan. What a visitor writes is outside text and personal data: it is cut to length here, and
// it is kept only until an admin deletes it.

/** The plan an admin gives a customer after a request, and whose card the website shows while an admin switches it on. */
export const CUSTOM_PLAN_ID = 'custom'

/** The longest name, and the longest message, that the form takes. */
export const MOST_SALES_NAME = 100
export const MOST_SALES_MESSAGE = 2000

/** What a visitor sends through the form of the card "Contact sales". */
export const contactSalesSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, 'must not be empty')
    .max(MOST_SALES_NAME, `must be at most ${String(MOST_SALES_NAME)} characters`),
  email: emailSchema,
  message: z
    .string()
    .trim()
    .min(1, 'must not be empty')
    .max(MOST_SALES_MESSAGE, `must be at most ${String(MOST_SALES_MESSAGE)} characters`)
})

export type ContactSales = z.infer<typeof contactSalesSchema>

/** What the form is answered: the request is kept, and nothing of it is given back. */
export const contactSalesSentSchema = z.strictObject({ sent: z.literal(true) })

export type ContactSalesSent = z.infer<typeof contactSalesSentSchema>

/** A request as an admin with `plans.manage` reads it. */
export const salesRequestSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  message: z.string(),
  createdAt: z.iso.datetime()
})

export type SalesRequest = z.infer<typeof salesRequestSchema>

/** The requests that wait for an answer, the oldest first. */
export const salesRequestsSchema = z.strictObject({ requests: z.array(salesRequestSchema) })

export type SalesRequests = z.infer<typeof salesRequestsSchema>

/** The plan an admin gives a user: by its id in the catalog. The user's limits are raised apart, on their page. */
export const giveUserPlanSchema = z.strictObject({ plan: z.string().trim().min(1).max(40) })

export type GiveUserPlan = z.infer<typeof giveUserPlanSchema>

/** What giving a plan answers: the user's plan now. */
export const userPlanGivenSchema = z.strictObject({ plan: z.string() })

export type UserPlanGiven = z.infer<typeof userPlanGivenSchema>
