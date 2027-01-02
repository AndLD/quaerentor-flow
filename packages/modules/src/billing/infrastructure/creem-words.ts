import {
  PAYMENT_MODE,
  PLAN_PERIOD,
  type PaymentMode,
  SUBSCRIPTION_STATE,
  TEST_OFFER,
  type TestOffer
} from '@quaerentor/contracts'
import { z } from 'zod'
import {
  GATEWAY_EVENT,
  type GatewayEventKind,
  type GatewayPayment,
  type GatewaySubscription,
  type PlanAndPeriod
} from '../application/payment-gateway.js'

// Creem's names, states and shapes, and the rules that turn them into the service's words (record 0009). Nothing outside the adapter reads this
// file. Each rule marked "not proved" rests on Creem's documentation alone, until the test payments of 17.1 show what Creem does; the list of
// them is in the log of 17.3.

/** The name of the gateway, which a subscription of the live store records. */
export const CREEM = 'creem'

/**
 * The name each store of Creem is known by in the service (17.15): the test store is a gateway of its own, so that its subscriptions, checkouts and
 * events are never found by the ids or the handling of the live one, even where the two stores gave the same id.
 */
export const CREEM_GATEWAY: Readonly<Record<PaymentMode, string>> = {
  [PAYMENT_MODE.Live]: CREEM,
  [PAYMENT_MODE.Test]: 'creem-test'
}

/** The header of Creem's signature: an HMAC-SHA256 of the raw body with the endpoint's secret, in hex. */
export const CREEM_SIGNATURE_HEADER = 'creem-signature'

/** The key of the checkout's metadata that holds the service's id of the checkout, which Creem hands back with the subscription. */
export const CHECKOUT_ID_KEY = 'checkoutId'

/** The word of a period in a product's key: fixed by 17.1 (`plus-monthly`, `pro-yearly`). */
const PERIOD_WORD = { [PLAN_PERIOD.Month]: 'monthly', [PLAN_PERIOD.Year]: 'yearly' } as const

/** The key (`external_id`) of the product that sells a plan for a period, as 17.1 fixed it. */
export const productKeyOf = ({ planId, period }: PlanAndPeriod): string => `${planId}-${PERIOD_WORD[period]}`

/** The billing period of Creem that a period of the service is sold with. */
export const BILLING_PERIOD = { [PLAN_PERIOD.Month]: 'every-month', [PLAN_PERIOD.Year]: 'every-year' } as const

/** The billing period of the daily products of the test store. */
export const DAILY_PERIOD = 'every-day'

/**
 * The keys of the daily products of the test store alone (`creem.test-only.catalog.json`, 17.1), by the offer and the plan they give in the
 * service. A live store never sells them, and their keys are read as a plan only by the adapter of the test store.
 */
export const TEST_DAILY_KEY: Readonly<Record<TestOffer, Readonly<Record<string, string>>>> = {
  [TEST_OFFER.Daily]: { plus: 'test-daily-small', pro: 'test-daily-big' },
  [TEST_OFFER.DailyAfterTrial]: { pro: 'test-daily-trial' }
}

/** What a product of the store sells in the service's words: a plan for a period, and the daily product of the test store it is, if any. */
export interface SoldProduct {
  readonly plan: PlanAndPeriod
  readonly testOffer: TestOffer | null
}

/**
 * What a product's key sells: a plan's own product in either store, and a daily product of the test store only in the test store (a daily product
 * gives its plan for a month in the service's words; its period at the gateway is a day). Nothing for a key the service does not sell.
 */
export function soldByKey(key: string | null | undefined, environment: PaymentMode): SoldProduct | null {
  const plan = planOfProductKey(key)
  if (plan !== null) return { plan, testOffer: null }
  if (environment !== PAYMENT_MODE.Test) return null
  for (const [offer, keys] of Object.entries(TEST_DAILY_KEY) as [TestOffer, Readonly<Record<string, string>>][]) {
    const planId = Object.keys(keys).find((id) => keys[id] === key)
    if (planId !== undefined) return { plan: { planId, period: PLAN_PERIOD.Month }, testOffer: offer }
  }
  return null
}

/** The plan and the period a product's key names; nothing for a product the service does not sell (the daily products of the test store). */
export function planOfProductKey(key: string | null | undefined): PlanAndPeriod | null {
  const match = /^([a-z][a-z0-9]*)-(monthly|yearly)$/.exec(key ?? '')
  if (match === null) return null
  return { planId: match[1] as string, period: match[2] === 'monthly' ? PLAN_PERIOD.Month : PLAN_PERIOD.Year }
}

/**
 * The state of a subscription by Creem's status. Not proved: `unpaid` taken as the end of the tries of a failed renewal, and `paused` as no plan
 * (the service never pauses one, and the customer's page cannot).
 */
const STATE_OF_STATUS: Readonly<Record<string, GatewaySubscription['state']>> = {
  active: SUBSCRIPTION_STATE.Active,
  trialing: SUBSCRIPTION_STATE.Active,
  scheduled_cancel: SUBSCRIPTION_STATE.Ending,
  past_due: SUBSCRIPTION_STATE.PastDue,
  unpaid: SUBSCRIPTION_STATE.Ended,
  canceled: SUBSCRIPTION_STATE.Ended,
  paused: SUBSCRIPTION_STATE.Ended
}

/**
 * The service's kind of each of Creem's kinds of event. Not proved: `subscription.expired` taken as a failed renewal whose tries go on (the
 * documentation says that it leaves the status as it was), and `subscription.unpaid` as the end of the tries.
 */
const KIND_OF_EVENT: Readonly<Record<string, GatewayEventKind>> = {
  'checkout.completed': GATEWAY_EVENT.Paid,
  'subscription.paid': GATEWAY_EVENT.Paid,
  'subscription.active': GATEWAY_EVENT.Updated,
  'subscription.update': GATEWAY_EVENT.Updated,
  'subscription.past_due': GATEWAY_EVENT.PaymentFailed,
  'subscription.expired': GATEWAY_EVENT.PaymentFailed,
  'subscription.scheduled_cancel': GATEWAY_EVENT.Cancelled,
  'subscription.canceled': GATEWAY_EVENT.Ended,
  'subscription.unpaid': GATEWAY_EVENT.Ended,
  'subscription.paused': GATEWAY_EVENT.Ended,
  'refund.created': GATEWAY_EVENT.Refunded,
  'dispute.created': GATEWAY_EVENT.Disputed
}

export const kindOfEvent = (eventType: string): GatewayEventKind => KIND_OF_EVENT[eventType] ?? GATEWAY_EVENT.Other

/** The state an event of a kind leaves a subscription in, whatever the status it carries; nothing where the status tells. */
const STATE_OF_KIND: Partial<Record<GatewayEventKind, GatewaySubscription['state']>> = {
  [GATEWAY_EVENT.Paid]: SUBSCRIPTION_STATE.Active,
  [GATEWAY_EVENT.PaymentFailed]: SUBSCRIPTION_STATE.PastDue,
  [GATEWAY_EVENT.Cancelled]: SUBSCRIPTION_STATE.Ending,
  [GATEWAY_EVENT.Ended]: SUBSCRIPTION_STATE.Ended
}

/** A reference that Creem gives as an object or as its id alone. */
const referenceSchema = z.union([z.string(), z.looseObject({ id: z.string() })])

export const creemProductSchema = z.looseObject({
  id: z.string(),
  price: z.number().optional(),
  currency: z.string().optional(),
  billing_period: z.string().optional(),
  status: z.string().optional(),
  external_id: z.string().nullable().optional()
})

export type CreemProduct = z.infer<typeof creemProductSchema>

export const creemSubscriptionSchema = z.looseObject({
  id: z.string(),
  status: z.string().optional(),
  customer: referenceSchema.nullable().optional(),
  product: z.union([z.string(), creemProductSchema]).nullable().optional(),
  current_period_end_date: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  mode: z.string().optional()
})

export type CreemSubscription = z.infer<typeof creemSubscriptionSchema>

/** An event of Creem: the envelope the documentation shows; its object is read by its kind. */
export const creemEventSchema = z.looseObject({
  id: z.string().min(1),
  eventType: z.string().min(1),
  created_at: z.number(),
  object: z.looseObject({ mode: z.string().optional() })
})

/**
 * The mode of an object. Not proved for live: 17.1 saw `"mode":"test"` on every object of the test store, and the documentation does not name
 * the live word, so anything but `test` is live, and an object with no mode takes the adapter's environment.
 */
export function modeOf(mode: string | undefined, environment: PaymentMode): PaymentMode {
  if (mode === undefined) return environment
  return mode === PAYMENT_MODE.Test ? PAYMENT_MODE.Test : PAYMENT_MODE.Live
}

const idOf = (reference: z.infer<typeof referenceSchema> | null | undefined): string | null =>
  reference === null || reference === undefined ? null : typeof reference === 'string' ? reference : reference.id

const dateOf = (value: string | null | undefined): Date | null => {
  if (value === null || value === undefined) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** What a checkout adds to its subscription when Creem gives them apart: the product, the customer and the metadata of the checkout. */
export interface CheckoutParts {
  readonly product?: CreemProduct | string | null | undefined
  readonly customer?: z.infer<typeof referenceSchema> | null | undefined
  readonly metadata?: Readonly<Record<string, unknown>> | null | undefined
}

/** A subscription of Creem in the service's words; the kind of the event that carried it decides its state where the kind tells it. */
export function subscriptionOf(
  subscription: CreemSubscription,
  environment: PaymentMode,
  kind: GatewayEventKind | null = null,
  parts: CheckoutParts = {}
): GatewaySubscription {
  // A checkout's subscription names its product by the id alone, and the checkout carries the product whole
  const product =
    typeof subscription.product === 'object' && subscription.product !== null
      ? subscription.product
      : (parts.product ?? subscription.product ?? null)
  const metadata = subscription.metadata ?? parts.metadata ?? null
  const checkoutId = metadata?.[CHECKOUT_ID_KEY]
  const sold = typeof product === 'object' && product !== null ? soldByKey(product.external_id, environment) : null
  return {
    subscriptionId: subscription.id,
    customerId: idOf(subscription.customer ?? parts.customer),
    plan: sold?.plan ?? null,
    testOffer: sold?.testOffer ?? null,
    state:
      (kind === null ? undefined : STATE_OF_KIND[kind]) ??
      STATE_OF_STATUS[subscription.status ?? ''] ??
      SUBSCRIPTION_STATE.Active,
    periodEnd: dateOf(subscription.current_period_end_date),
    checkoutId: typeof checkoutId === 'string' ? checkoutId : null,
    mode: modeOf(subscription.mode, environment)
  }
}

/**
 * The subscription an event's object tells of: the object itself for `subscription.*`; its `subscription` for a checkout, a refund and a dispute,
 * with the checkout's product, customer and metadata beside it. Nothing when the object names no subscription (an order of a one-time product).
 */
export function subscriptionOfEvent(
  eventType: string,
  object: Readonly<Record<string, unknown>>,
  environment: PaymentMode,
  kind: GatewayEventKind
): GatewaySubscription | null {
  if (eventType.startsWith('subscription.')) {
    const parsed = creemSubscriptionSchema.safeParse(object)
    return parsed.success ? subscriptionOf(parsed.data, environment, kind) : null
  }
  const inner = creemSubscriptionSchema.safeParse(object['subscription'])
  if (!inner.success) return null
  const checkout = z
    .looseObject({ metadata: z.record(z.string(), z.unknown()).nullable().optional() })
    .safeParse(object['checkout'])
  const product = creemProductSchema.safeParse(object['product'])
  const customer = referenceSchema.safeParse(object['customer'])
  const metadata = z.record(z.string(), z.unknown()).safeParse(object['metadata'])
  return subscriptionOf(
    { ...inner.data, mode: inner.data.mode ?? (object['mode'] as string | undefined) },
    environment,
    kind === GATEWAY_EVENT.Paid ? kind : null,
    {
      product: product.success ? product.data : null,
      customer: customer.success ? customer.data : null,
      metadata: metadata.success ? metadata.data : checkout.success ? checkout.data.metadata : null
    }
  )
}

const moneyOfSchema = z.looseObject({
  id: z.string().optional(),
  amount: z.number().optional(),
  amount_paid: z.number().optional(),
  currency: z.string().optional()
})

const moneyOf = (value: unknown, transactionId: string | null): GatewayPayment => {
  const parsed = moneyOfSchema.safeParse(value)
  if (!parsed.success) return { amountCents: null, currency: null, transactionId }
  return {
    amountCents: parsed.data.amount_paid ?? parsed.data.amount ?? null,
    currency: parsed.data.currency ?? null,
    transactionId: transactionId ?? parsed.data.id ?? null
  }
}

const textOf = (value: unknown): string | null => {
  if (typeof value === 'string') return value
  const reference = z.looseObject({ id: z.string() }).safeParse(value)
  return reference.success ? reference.data.id : null
}

/**
 * What an event says was charged, given back or disputed: the one place that reads it, so that what the test payments of 17.15 show is changed here
 * alone (the list is in the log of 17.3). NOT RECORDED, from the documentation: a payment taken is `order.amount_paid` (else `order.amount`) of
 * `checkout.completed` and `last_transaction.amount_paid` (else `.amount`) of `subscription.paid`; a refund is `refund_amount` in `refund_currency`;
 * a dispute is `amount` in `currency`. A failed renewal names no amount, and what an event does not tell is `null`: never the price of the plan.
 * Nothing for an event that is no payment's.
 */
export function paymentOfEvent(
  eventType: string,
  object: Readonly<Record<string, unknown>>,
  kind: GatewayEventKind
): GatewayPayment | null {
  if (kind === GATEWAY_EVENT.PaymentFailed) return { amountCents: null, currency: null, transactionId: null }
  if (kind === GATEWAY_EVENT.Refunded) {
    const refund = z
      .looseObject({ refund_amount: z.number().optional(), refund_currency: z.string().optional() })
      .safeParse(object)
    return {
      amountCents: refund.success ? (refund.data.refund_amount ?? null) : null,
      currency: refund.success ? (refund.data.refund_currency ?? null) : null,
      transactionId: textOf(object['transaction']) ?? textOf(object['id'])
    }
  }
  if (kind === GATEWAY_EVENT.Disputed) {
    return { ...moneyOf(object, null), transactionId: textOf(object['transaction']) ?? textOf(object['id']) }
  }
  if (kind !== GATEWAY_EVENT.Paid) return null
  if (eventType === 'checkout.completed') {
    const order = object['order']
    const reference =
      typeof order === 'object' && order !== null ? (order as Record<string, unknown>)['transaction'] : null
    return moneyOf(order, textOf(reference))
  }
  return moneyOf(object['last_transaction'], textOf(object['last_transaction_id']))
}
