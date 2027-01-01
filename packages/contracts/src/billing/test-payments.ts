import { z } from 'zod'
import { limitsSchema } from '../plans/limits.js'
import { planPeriodSchema, PRICE_CURRENCY } from '../plans/prices.js'
import { startCheckoutSchema, subscriptionSchema } from './subscriptions.js'

// The page of test payments of the admin area (task 17.15): the plans bought, changed and cancelled in the gateway's test store, with no real
// money, by an admin with `billing.test`, whatever the switch of buying says. A test plan holds for that admin's own account alone, until they end it.

/**
 * The products of the test store alone that renew every day (`deploy/creem/creem.test-only.catalog.json`, task 17.1), so that a renewal is seen
 * within a day: `daily` renews from the first day, `dailyAfterTrial` after a trial of one day at the gateway. Never sold in live.
 */
export const TEST_OFFER = { Daily: 'daily', DailyAfterTrial: 'dailyAfterTrial' } as const

export const testOfferSchema = z.enum([TEST_OFFER.Daily, TEST_OFFER.DailyAfterTrial])

export type TestOffer = z.infer<typeof testOfferSchema>

/** A daily product of the test store: the plan it gives in the service, its price a day at the store, and the days of the gateway's own trial. */
export interface TestDailyProduct {
  readonly offer: TestOffer
  readonly planId: string
  readonly amountCents: number
  readonly trialDays: number
}

/** The daily products of the test store, as `creem.test-only.catalog.json` has them: the small one gives Plus, the big one and the trial's Pro. */
export const TEST_DAILY_PRODUCTS: readonly TestDailyProduct[] = [
  { offer: TEST_OFFER.Daily, planId: 'plus', amountCents: 100, trialDays: 0 },
  { offer: TEST_OFFER.Daily, planId: 'pro', amountCents: 200, trialDays: 0 },
  { offer: TEST_OFFER.DailyAfterTrial, planId: 'pro', amountCents: 100, trialDays: 1 }
]

/**
 * What a test card cannot bring about, which the page sends for the admin's own test subscription through the same handling as a webhook: a
 * renewal (also a later try that succeeds), a renewal that failed, the end of its tries, a refund and a dispute.
 */
export const TEST_EVENT = {
  Renewal: 'renewal',
  Failed: 'failed',
  TriesEnded: 'triesEnded',
  Refund: 'refund',
  Dispute: 'dispute'
} as const

export const testEventKindSchema = z.enum([
  TEST_EVENT.Renewal,
  TEST_EVENT.Failed,
  TEST_EVENT.TriesEnded,
  TEST_EVENT.Refund,
  TEST_EVENT.Dispute
])

export type TestEventKind = z.infer<typeof testEventKindSchema>

/**
 * The published test cards of the gateway (docs.creem.io, "Test mode"), shown on every step of the page so that a person types one on the
 * gateway's page; no agent types a card number there.
 */
export const TEST_CARDS = {
  succeeds: '4111 1111 1111 1111',
  declined: '4507 9900 0000 0028',
  noFunds: '4507 9900 0000 0010',
  wrongCvc: '4507 9900 0000 0044'
} as const

/**
 * A test checkout: a plan and a period of the catalog at its current price, or a daily product of the test store for that plan, with a promo code
 * as a user's checkout takes one (its use by a test payment counts nowhere).
 */
export const startTestCheckoutSchema = startCheckoutSchema.extend({ offer: testOfferSchema.nullable() })

export type StartTestCheckout = z.infer<typeof startTestCheckoutSchema>

/** An event made for the admin's own test subscription. */
export const sendTestEventSchema = z.strictObject({ kind: testEventKindSchema })

export type SendTestEvent = z.infer<typeof sendTestEventSchema>

/** The names of the limits of a plan. */
export const limitNameSchema = limitsSchema.keyof()

export type LimitName = z.infer<typeof limitNameSchema>

/** What the page offers to buy in the test store: a plan and a period at a price, the daily product it is sold as, and the limits lower than now. */
export const testOfferItemSchema = z.strictObject({
  planId: z.string(),
  period: planPeriodSchema,
  offer: testOfferSchema.nullable(),
  amountCents: z.number().int().nonnegative(),
  currency: z.literal(PRICE_CURRENCY),
  /** The days of the gateway's own trial before the first charge; 0 for none. */
  trialDays: z.number().int().nonnegative(),
  /** The limits of that plan that are lower than those of the admin's plan now: what the plan would hold back. */
  lowerLimits: z.array(limitNameSchema)
})

export type TestOfferItem = z.infer<typeof testOfferItemSchema>

/** What the service made of a stored event: applied, older than what it knew, with no buyer it knows, or nothing it acts on; nothing before it is handled. */
export const EVENT_OUTCOMES = ['applied', 'older', 'no-buyer', 'nothing'] as const

/**
 * An event of the gateway for one of the admin's test subscriptions, for comparing the gateway's real answers with its documentation: its id, the
 * gateway's kind and the service's, when it was made and received, what became of it, whether the service made it itself, and its body with every
 * personal value hidden.
 */
export const testPaymentEventSchema = z.strictObject({
  id: z.string(),
  gatewayKind: z.string(),
  kind: z.string(),
  occurredAt: z.iso.datetime(),
  receivedAt: z.iso.datetime(),
  outcome: z.enum(EVENT_OUTCOMES).nullable(),
  madeHere: z.boolean(),
  /** The body as the gateway sent it, parsed, with every personal value hidden. */
  payload: z.unknown()
})

export type TestPaymentEvent = z.infer<typeof testPaymentEventSchema>

/**
 * The page of test payments for the signed-in admin: whether a test store is set, their plan now and the one they are back on when the test ends
 * (with the limits that are lower there), what is offered, their test subscription and their running test trial, and the events of their test
 * subscriptions, newest first.
 */
export const adminTestPaymentsSchema = z.strictObject({
  store: z.boolean(),
  plan: z.string(),
  planAfterTest: z.string(),
  lowerAfterTest: z.array(limitNameSchema),
  offers: z.array(testOfferItemSchema),
  subscription: subscriptionSchema.extend({ testOffer: testOfferSchema.nullable() }).nullable(),
  trialEndsAt: z.iso.datetime().nullable(),
  events: z.array(testPaymentEventSchema)
})

export type AdminTestPayments = z.infer<typeof adminTestPaymentsSchema>

/** The path of the route that takes the gateway's events of each mode: the test store's endpoint is set to the second (task 17.14). */
export const WEBHOOK_PATH = { live: '/billing/webhook', test: '/billing/webhook/test' } as const
