import { z } from 'zod'
import { planPeriodSchema } from '../plans/prices.js'
import { paymentModeSchema, subscriptionStateSchema } from './subscriptions.js'

// What the admins see of the subscriptions and the payments (task 17.8): what is needed to help a user, and no secret. The service holds no card, so
// no number of one is here; the gateway's own ids are, so that an admin finds the subscription on the gateway's page.

/** Why a paid plan ended, as the notice that tells the user says it (task 17.8); the words of each are the website's. */
export const PLAN_END_CAUSE = {
  /** The tries of a failed renewal ran out. */
  PaymentFailed: 'payment_failed',
  /** The user's own cancellation reached the end of the paid period. */
  Cancelled: 'cancelled',
  Refund: 'refund',
  Dispute: 'dispute',
  /** The gateway ended it, and nothing tells why. */
  Other: 'other'
} as const

export type PlanEndCause = (typeof PLAN_END_CAUSE)[keyof typeof PLAN_END_CAUSE]

const causes = Object.values(PLAN_END_CAUSE)

/** Whether a value is a cause of the end of a paid plan. */
export const isPlanEndCause = (value: unknown): value is PlanEndCause => causes.some((cause) => cause === value)

/** The person a subscription belongs to: nothing once their account is erased (the record stays for the accounts). */
const subscriberSchema = z.strictObject({ id: z.uuid(), email: z.string().nullable() })

/** What a subscription costs and what it is: the plan, the period and the price it holds (which a later change of the catalog never reaches). */
export const adminSubscriptionSchema = z.strictObject({
  id: z.uuid(),
  user: subscriberSchema.nullable(),
  gateway: z.string(),
  /** The gateway's own ids of the subscription and of its customer, to find them on the gateway's page. */
  gatewaySubscriptionId: z.string(),
  gatewayCustomerId: z.string().nullable(),
  /** Test or live, apart: a test subscription is an admin's try and is counted nowhere. */
  mode: paymentModeSchema,
  planId: z.string(),
  period: planPeriodSchema,
  state: subscriptionStateSchema,
  price: z.strictObject({ amountCents: z.number().int().nonnegative(), currency: z.string() }),
  periodEnd: z.iso.datetime().nullable(),
  /** The smaller plan that begins at the end of the paid period. */
  next: z.strictObject({ planId: z.string(), period: planPeriodSchema }).nullable(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  /** Why it ended: `gateway`, `refund`, `dispute`, `deletion` or `duplicate`. */
  endReason: z.string().nullable()
})

export type AdminSubscription = z.infer<typeof adminSubscriptionSchema>

/** What the gateway told, in the service's words: an event of a payment or of the subscription, and what became of it. */
export const adminBillingEventSchema = z.strictObject({
  /** The gateway's id of the event. */
  id: z.string(),
  gateway: z.string(),
  /** The subscription it is about, by the gateway's id. */
  gatewaySubscriptionId: z.string(),
  /** `paid`, `paymentFailed`, `cancelled`, `ended`, `refunded`, `disputed`, `updated` or `other`. */
  kind: z.string(),
  /** The gateway's own name of the kind; `comparison` for what the daily comparison repaired. */
  gatewayKind: z.string(),
  mode: paymentModeSchema,
  occurredAt: z.iso.datetime(),
  /** When the service took the event; nothing while it waits for the job. */
  handledAt: z.iso.datetime().nullable(),
  /** `applied`, `older`, `no-buyer` or `nothing`. */
  outcome: z.string().nullable()
})

export type AdminBillingEvent = z.infer<typeof adminBillingEventSchema>

/** The place in the list that a next page starts after: the time a subscription began and its id. */
const billingCursorSchema = z.strictObject({ startedAt: z.iso.datetime(), id: z.uuid() })

/** The most a search of the subscriptions answers at once. */
export const BILLING_PAGE_SIZE = 50

/** The shortest part of an email that a search takes, so that a letter does not list every account. */
export const BILLING_EMAIL_MIN = 3

/** A search of the subscriptions: one mode at a time, so that test and live never mix; a state; a part of the email; the next page. */
export const billingSearchSchema = z.strictObject({
  mode: paymentModeSchema,
  state: subscriptionStateSchema.optional(),
  email: z.string().trim().min(BILLING_EMAIL_MIN).max(200).optional(),
  after: billingCursorSchema.optional()
})

export type BillingSearch = z.infer<typeof billingSearchSchema>

export const billingListSchema = z.strictObject({
  subscriptions: z.array(adminSubscriptionSchema),
  next: billingCursorSchema.nullable()
})

export type BillingList = z.infer<typeof billingListSchema>

/** The most events of one user that the page shows. */
export const BILLING_EVENTS_SHOWN = 100

/** One user's billing: their subscriptions in both modes and the newest events of them, for an admin who helps them. */
export const userBillingSchema = z.strictObject({
  user: subscriberSchema,
  /** The plan the user holds now, which follows a subscription, a trial or what an admin gave. */
  plan: z.string(),
  subscriptions: z.array(adminSubscriptionSchema),
  events: z.array(adminBillingEventSchema)
})

export type UserBilling = z.infer<typeof userBillingSchema>
