import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { planPeriodSchema } from '../plans/prices.js'
import { promoCodeInputSchema } from './promo-codes.js'

// The subscriptions taken through the payment gateway (task 17.3, record 0009): the switch of buying, the checkout, the states of a subscription and
// the regions where no payment is taken. The gateway's own names never appear here; its adapter turns them into these.

/** The three positions of the switch of buying (billing, Payments): closed by default, open for the people with a chosen tag, or open to everyone. */
export const BUYING = { Closed: 'closed', Tagged: 'tagged', Everyone: 'everyone' } as const

export const buyingPositionSchema = z.enum([BUYING.Closed, BUYING.Tagged, BUYING.Everyone])

export type BuyingPosition = z.infer<typeof buyingPositionSchema>

/** The switch as an admin sets it: a tag is named exactly when the position is `tagged`. */
export const setBuyingSchema = z
  .strictObject({ position: buyingPositionSchema, tagId: z.uuid().nullable() })
  .refine(({ position, tagId }) => (position === BUYING.Tagged) === (tagId !== null), {
    error: 'a tag is named when, and only when, buying is open for a tag',
    path: ['tagId']
  })

export type SetBuying = z.infer<typeof setBuyingSchema>

const buyingTagSchema = z.strictObject({ id: z.uuid(), title: z.string() })

/**
 * The switch as the admin area shows it: its position, the tag with its title, who changed it last and when (nothing before the first change), and
 * every tag of the users to choose from, so that the page needs no other permission.
 */
export const adminBuyingSchema = z.strictObject({
  position: buyingPositionSchema,
  tag: buyingTagSchema.nullable(),
  tags: z.array(buyingTagSchema),
  changedAt: z.iso.datetime().nullable(),
  changedBy: z.strictObject({ id: z.uuid(), email: z.string().nullable() }).nullable(),
  /** Whether the gateway's live store is set: with none, buying stays closed whatever the switch says (task 17.15). */
  liveStore: z.boolean()
})

export type AdminBuying = z.infer<typeof adminBuyingSchema>

/**
 * Where the gateway takes no payment, as it lists them (docs.creem.io, "Supported countries", read on 2027-01-01): countries by their ISO code,
 * and the regions of Ukraine by a name of their own, since they have no code. Kept as configuration here; a change of the gateway's list is made
 * here and nowhere else, and the pricing page and the checkout say it before the payment.
 */
export const UNPAID_REGIONS = [
  'AF',
  'AQ',
  'BY',
  'MM',
  'BI',
  'CF',
  'TD',
  'CU',
  'UA-43',
  'CD',
  'CG',
  'UA-14',
  'ER',
  'HT',
  'IR',
  'IQ',
  'UA-65',
  'LY',
  'UA-09',
  'ML',
  'AN',
  'NI',
  'KP',
  'RU',
  'SO',
  'SS',
  'SD',
  'SY',
  'VE',
  'YE',
  'UA-23',
  'ZW'
] as const

export const unpaidRegionSchema = z.enum(UNPAID_REGIONS)

export type UnpaidRegion = z.infer<typeof unpaidRegionSchema>

/**
 * Whether the person may buy now, and where no payment is taken: the website and the cabinet ask it before they offer a checkout. `open` is false
 * for everyone while buying is closed or no live store of the gateway is set, and for a person without the chosen tag (or not signed in) while it
 * is open for a tag.
 */
export const buyingStatusSchema = z.strictObject({
  open: z.boolean(),
  unpaidRegions: z.array(unpaidRegionSchema)
})

export type BuyingStatus = z.infer<typeof buyingStatusSchema>

/** The paid plan and the period a checkout is asked for: a plan of the catalog with a current price for that period. */
export const startCheckoutSchema = z.strictObject({
  planId: z.string().trim().min(1).max(40),
  period: planPeriodSchema,
  /** A promo code the buyer typed (task 17.5): checked at the checkout, and the gateway takes its discount. */
  promoCode: promoCodeInputSchema.optional()
})

export type StartCheckout = z.infer<typeof startCheckoutSchema>

/** The address of the gateway's page where the buyer pays; the web app sends the buyer there. */
export const checkoutSchema = z.strictObject({ url: z.url() })

export type Checkout = z.infer<typeof checkoutSchema>

/**
 * The states of a subscription in the service's words (billing, Payments):
 * - `active`: paid for the period; `pastDue`: a renewal failed and the gateway tries again, the plan is kept;
 * - `ending`: cancelled, the plan stays to the end of the paid period;
 * - `ended`: no plan any more (the period ran out after a cancellation, the tries of a renewal ended, a refund, a dispute, the deletion of the
 *   account).
 */
export const SUBSCRIPTION_STATE = {
  Active: 'active',
  PastDue: 'pastDue',
  Ending: 'ending',
  Ended: 'ended'
} as const

export const subscriptionStateSchema = z.enum([
  SUBSCRIPTION_STATE.Active,
  SUBSCRIPTION_STATE.PastDue,
  SUBSCRIPTION_STATE.Ending,
  SUBSCRIPTION_STATE.Ended
])

export type SubscriptionState = z.infer<typeof subscriptionStateSchema>

/** Whether the gateway took the payments of a subscription with real money or in its test mode; recorded from the first event (task 17.15). */
export const PAYMENT_MODE = { Test: 'test', Live: 'live' } as const

export const paymentModeSchema = z.enum([PAYMENT_MODE.Test, PAYMENT_MODE.Live])

export type PaymentMode = z.infer<typeof paymentModeSchema>

/** An amount of money in cents of a currency: what a subscription pays, or what a plan that waits will pay. */
const moneySchema = z.strictObject({ amountCents: z.number().int().nonnegative(), currency: z.string() })

/**
 * The user's subscription: the plan and the period it pays for, the price it holds (the next payment, while it is active), its state, the end of the
 * paid period and a smaller plan that waits for it, with the price that plan will be paid at.
 */
export const subscriptionSchema = z.strictObject({
  planId: z.string(),
  period: planPeriodSchema,
  state: subscriptionStateSchema,
  mode: paymentModeSchema,
  /** The price the subscription pays for each period (task 17.7): a later change of the catalog never reaches it. */
  price: moneySchema,
  periodEnd: z.iso.datetime().nullable(),
  /** A smaller plan or a shorter period that begins at the end of the paid period, with its price; nothing when none waits. */
  next: z.strictObject({ planId: z.string(), period: planPeriodSchema, price: moneySchema }).nullable()
})

export type Subscription = z.infer<typeof subscriptionSchema>

/**
 * The signed-in user's subscription, or nothing when they have none that holds a plan, and the plan an admin gave them that is in force (task 17.6), or
 * nothing: a given plan is no subscription, so it has nothing to pay at the gateway and nothing to cancel, and the cabinet says where the plan comes from.
 */
export const mySubscriptionSchema = z.strictObject({
  subscription: subscriptionSchema.nullable(),
  given: z.strictObject({ planId: z.string() }).nullable()
})

export type MySubscription = z.infer<typeof mySubscriptionSchema>

/** A change of the plan or of the period of the user's subscription: a bigger one begins at once, a smaller one at the end of the paid period. */
export const changeSubscriptionSchema = startCheckoutSchema.omit({ promoCode: true })

export type ChangeSubscription = z.infer<typeof changeSubscriptionSchema>

/**
 * The address of the customer's own page at the gateway (task 17.7), where the card is replaced and the invoices are: the web app sends the
 * customer there. The link holds for a short time, so it is asked for when the customer presses, never kept.
 */
export const customerPageSchema = z.strictObject({ url: z.url() })

export type CustomerPage = z.infer<typeof customerPageSchema>

/** What the gateway's call to the service is answered with, once the event is stored. */
export const webhookReceivedSchema = z.strictObject({ received: z.literal(true) })

export type WebhookReceived = z.infer<typeof webhookReceivedSchema>

/**
 * The jobs of the billing: `settle` every few minutes (the stored events that no handling took, and the smaller plans whose paid period is ending),
 * and `compare` once a day (the subscriptions against the gateway's, task 17.12).
 */
export const BILLING_TASK = { Settle: 'settle', Compare: 'compare' } as const

export const billingJobSchema = z.object({ task: z.enum(BILLING_TASK) })
export type BillingJob = z.infer<typeof billingJobSchema>

/** The queue of that job, which the API consumes: only it holds the gateway's key. */
export const billingQueue: QueueDefinition<BillingJob> = {
  name: 'billing',
  parse: (value) => billingJobSchema.parse(value)
}
