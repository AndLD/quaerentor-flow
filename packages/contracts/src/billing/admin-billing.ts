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

const moneySchema = z.strictObject({ amountCents: z.number().int().nonnegative(), currency: z.string() })

/** What a discount takes off: a percent, an amount of the subscription's currency in cents, or months with nothing to pay. */
export const DISCOUNT_KIND = { Percent: 'percent', Amount: 'amount', FreeMonths: 'free_months' } as const
export const discountKindSchema = z.enum([DISCOUNT_KIND.Percent, DISCOUNT_KIND.Amount, DISCOUNT_KIND.FreeMonths])

/**
 * The discount a subscription runs under, as an admin reads it (the place of the promo codes of task 17.5: a subscription has none until they give one).
 * `value` is percent points, cents or months by the kind; `paymentsLeft` is how many payments it still takes off, nothing when it takes off every one.
 */
export const adminDiscountSchema = z.strictObject({
  code: z.string(),
  kind: discountKindSchema,
  value: z.number().int().positive(),
  paymentsLeft: z.number().int().positive().nullable()
})

export type AdminDiscount = z.infer<typeof adminDiscountSchema>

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
  price: moneySchema,
  /** The discount it runs under, shown beside the price held; nothing when it has none. */
  discount: adminDiscountSchema.nullable(),
  periodEnd: z.iso.datetime().nullable(),
  /** The smaller plan that begins at the end of the paid period, with the price it will pay. */
  next: z.strictObject({ planId: z.string(), period: planPeriodSchema, price: moneySchema }).nullable(),
  /** The next payment with its day and amount (the waiting plan's price when there is one); nothing for a subscription that is not active. */
  nextPayment: z
    .strictObject({
      amountCents: z.number().int().nonnegative(),
      currency: z.string(),
      at: z.iso.datetime().nullable()
    })
    .nullable(),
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
export const BILLING_USER_MIN = 3

/** The user of a search: the user's id, or a part of their email of at least three letters. */
const billingUserSchema = z.string().trim().min(BILLING_USER_MIN).max(200)

/** A search of the subscriptions: one mode at a time, so that test and live never mix; a state, a plan, a period; a user; the next page. */
export const billingSearchSchema = z.strictObject({
  mode: paymentModeSchema,
  state: subscriptionStateSchema.optional(),
  plan: z.string().trim().min(1).max(40).optional(),
  period: planPeriodSchema.optional(),
  user: billingUserSchema.optional(),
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

/** The result of a payment, as the gateway told it, and what a payment that was taken was for (the words of each are the website's). */
export const PAYMENT_RESULT = { Paid: 'paid', Failed: 'failed', Refunded: 'refunded', Disputed: 'disputed' } as const
export const PAYMENT_REASON = { First: 'first', Renewal: 'renewal', Difference: 'difference' } as const

export const paymentResultSchema = z.enum([
  PAYMENT_RESULT.Paid,
  PAYMENT_RESULT.Failed,
  PAYMENT_RESULT.Refunded,
  PAYMENT_RESULT.Disputed
])
export const paymentReasonSchema = z.enum([PAYMENT_REASON.First, PAYMENT_REASON.Renewal, PAYMENT_REASON.Difference])

export type PaymentResult = z.infer<typeof paymentResultSchema>
export type PaymentReason = z.infer<typeof paymentReasonSchema>

/**
 * A payment the gateway told of: what it charged, gave back or had disputed, and never the price of a plan in its place. An event that does not tell
 * the amount gives `null`, which the page says is not known. What a payment was for is `null` for a payment that failed and where it cannot be told.
 */
export const adminPaymentSchema = z.strictObject({
  id: z.uuid(),
  user: subscriberSchema.nullable(),
  gatewaySubscriptionId: z.string(),
  planId: z.string().nullable(),
  period: planPeriodSchema.nullable(),
  reason: paymentReasonSchema.nullable(),
  result: paymentResultSchema,
  amount: moneySchema.nullable(),
  mode: paymentModeSchema,
  at: z.iso.datetime()
})

export type AdminPayment = z.infer<typeof adminPaymentSchema>

/** A search of the payments: one mode at a time; a result; the days from and to (inclusive, as dates); a user; the next page. */
const paymentCursorSchema = z.strictObject({ at: z.iso.datetime(), id: z.uuid() })

export const paymentSearchSchema = z.strictObject({
  mode: paymentModeSchema,
  result: paymentResultSchema.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  user: billingUserSchema.optional(),
  after: paymentCursorSchema.optional()
})

export type PaymentSearch = z.infer<typeof paymentSearchSchema>

export const paymentListSchema = z.strictObject({
  payments: z.array(adminPaymentSchema),
  next: paymentCursorSchema.nullable()
})

export type PaymentList = z.infer<typeof paymentListSchema>

/**
 * The three totals at the top of the page, of the live mode alone (a test payment, a plan an admin gave and a trial count nowhere): the users who pay
 * (a subscription that holds a plan, an ending one included, since it is paid to the end of its period), the income expected of a month (the price held
 * of each subscription that will renew, a yearly one by a twelfth, the ending ones left out; a discount that is running, once promo codes give one, is
 * taken off), and the renewals that failed and are tried again.
 */
export const billingTotalsSchema = z.strictObject({
  payingUsers: z.number().int().nonnegative(),
  monthlyIncome: moneySchema,
  failedOpen: z.number().int().nonnegative()
})

export type BillingTotals = z.infer<typeof billingTotalsSchema>
