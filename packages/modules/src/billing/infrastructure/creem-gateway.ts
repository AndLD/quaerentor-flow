import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import {
  LOWEST_PRICE_CENTS,
  PAYMENT_MODE,
  type PaymentMode,
  PLAN_PERIOD,
  TEST_DAILY_PRODUCTS,
  TEST_EVENT,
  type TestEventKind,
  type TestOffer
} from '@quaerentor/contracts'
import { describeError } from '@quaerentor/kernel'
import { z } from 'zod'
import {
  CANCEL_WHEN,
  type CancelWhen,
  CHANGE_CHARGE,
  type ChangeCharge,
  type CheckoutDiscount,
  type CheckoutToMake,
  EventRefused,
  GATEWAY_EVENT,
  GatewayRefused,
  type GatewayEvent,
  type GatewaySubscription,
  MADE_HERE,
  type MadeCheckout,
  type MadeCustomerPage,
  type MadePrice,
  type PaymentGateway,
  type PaymentLoss,
  type PlanAndPeriod,
  type PricedPlan,
  type PriceToMake,
  type SignedCall
} from '../application/payment-gateway.js'
import {
  BILLING_PERIOD,
  CHECKOUT_ID_KEY,
  CREEM_GATEWAY,
  CREEM_SIGNATURE_HEADER,
  type CreemSubscription,
  DAILY_PERIOD,
  type CreemProduct,
  creemEventSchema,
  creemProductSchema,
  creemSubscriptionSchema,
  kindOfEvent,
  modeOf,
  productKeyOf,
  soldByKey,
  subscriptionOf,
  paymentOfEvent,
  subscriptionOfEvent,
  TEST_DAILY_KEY
} from './creem-words.js'

/** Where Creem's API answers, by the environment: test and live are separate stores with their own keys and data. */
export const CREEM_API_URL: Readonly<Record<PaymentMode, string>> = {
  [PAYMENT_MODE.Test]: 'https://test-api.creem.io',
  [PAYMENT_MODE.Live]: 'https://api.creem.io'
}

/** An answer of Creem slower than this counts as none. */
const CREEM_TIMEOUT_MS = 10_000

/** The settings of the adapter: the environment, its key, the secret of the webhook's endpoint, and an address for the tests' stub. */
export interface CreemSettings {
  readonly environment: PaymentMode
  readonly apiKey: string
  readonly webhookSecret: string
  /** Creem's address by the environment when not given. */
  readonly apiUrl?: string
}

/**
 * How a change of plan is charged at Creem. Not proved (17.1, the payments A and B): `proration-charge-immediately` charges the difference of a
 * bigger plan now, `proration-none` changes with no charge and no credit; a change may be refused while a discount is active.
 */
const UPDATE_BEHAVIOR: Readonly<Record<ChangeCharge, string>> = {
  [CHANGE_CHARGE.Difference]: 'proration-charge-immediately',
  [CHANGE_CHARGE.None]: 'proration-none'
}

/**
 * Whether Creem changes the plan of a subscription whose discount still lasts. Not proved (17.1, 17.15): by its documentation a change may be refused
 * while a discount is active, and a discount bound to the old product may not follow the new one, so the new price could come sooner or higher than
 * told. Until a test payment shows it, the service refuses such a change (it says so, and cancelling still works): the one place to turn this on.
 */
const PLAN_CHANGE_WHILE_DISCOUNTED = false

/** The months a discount of a number of payments lasts at Creem, which counts them in months: a monthly payment is one, a yearly one is twelve. */
const MONTHS_OF_A_PAYMENT = { [PLAN_PERIOD.Month]: 1, [PLAN_PERIOD.Year]: 12 } as const

/** The bytes of the random code made for one checkout: 80 bits, far beyond guessing. */
const GATEWAY_CODE_BYTES = 10

/** How a cancellation is asked of Creem: at once, or scheduled for the end of the period and then a cancellation (never a pause). */
const CANCEL_MODE: Readonly<Record<CancelWhen, { mode: string; onExecute?: string }>> = {
  [CANCEL_WHEN.Now]: { mode: 'immediate' },
  [CANCEL_WHEN.PeriodEnd]: { mode: 'scheduled', onExecute: 'cancel' }
}

/** How many items one page of a list asks for, and how many pages are read at most: a list longer than both is refused, never cut. */
const LIST_PAGE_SIZE = 100
const LIST_MOST_PAGES = 500

const paginationSchema = z.looseObject({ next_page: z.number().nullable() })

/**
 * NOT RECORDED: a page of Creem's list of subscriptions (`GET /v1/subscriptions/search`, found in Creem's own SDK and command line, 2027-01-01; the
 * REST reference has no page for it) holds the subscriptions, each with its id, and says which page comes next.
 */
const subscriptionsPageSchema = z.looseObject({
  items: z.array(z.looseObject({ id: z.string() })),
  pagination: paginationSchema
})

/**
 * NOT RECORDED: a page of Creem's list of transactions as its documentation shows it (docs.creem.io, "List all transactions", read on 2027-01-01):
 * each transaction names its subscription by id, or none for a one-time payment, and has a status (`refunded`, `partialRefund`, `chargedBack`).
 */
const transactionsPageSchema = z.looseObject({
  items: z.array(z.looseObject({ subscription: z.string().nullable().optional(), status: z.string().optional() })),
  pagination: paginationSchema
})

/** The statuses of a transaction that mean its payment is gone: the documentation's enum says `chargedBack`, and its dispute sample `chargeback`. */
const TRANSACTION_LOSS: Readonly<Record<string, PaymentLoss>> = {
  refunded: GATEWAY_EVENT.Refunded,
  chargedBack: GATEWAY_EVENT.Disputed,
  chargeback: GATEWAY_EVENT.Disputed
}

const productsSchema = z.looseObject({ items: z.array(creemProductSchema) })
const discountAnswerSchema = z.looseObject({ id: z.string().min(1) })
const checkoutAnswerSchema = z.looseObject({ checkout_url: z.url(), mode: z.string().optional() })
const customerPageAnswerSchema = z.looseObject({ customer_portal_link: z.url() })
const errorSchema = z.looseObject({ message: z.union([z.string(), z.array(z.string())]).optional() })

const digestOf = (secret: string, body: Buffer): Buffer => createHmac('sha256', secret).update(body).digest()

/** The kind of Creem's event that each event made for a test subscription is sent as, and the status it leaves the subscription in. */
const TEST_EVENT_OF: Readonly<Record<TestEventKind, { eventType: string; status?: string }>> = {
  [TEST_EVENT.Renewal]: { eventType: 'subscription.paid', status: 'active' },
  [TEST_EVENT.Failed]: { eventType: 'subscription.past_due', status: 'past_due' },
  [TEST_EVENT.TriesEnded]: { eventType: 'subscription.unpaid', status: 'unpaid' },
  [TEST_EVENT.Refund]: { eventType: 'refund.created' },
  [TEST_EVENT.Dispute]: { eventType: 'dispute.created' }
}

/** The end of the period that a renewal of a product begins after another, by the product's billing period at Creem. */
function renewedEnd(end: Date, billingPeriod: string | undefined): Date {
  const next = new Date(end)
  if (billingPeriod === DAILY_PERIOD) next.setUTCDate(next.getUTCDate() + 1)
  else if (billingPeriod === BILLING_PERIOD[PLAN_PERIOD.Year]) next.setUTCFullYear(next.getUTCFullYear() + 1)
  else next.setUTCMonth(next.getUTCMonth() + 1)
  return next
}

/**
 * The adapter of Creem (record 0009): the only code that knows Creem's API, its names and its states. It speaks to Creem's REST API with `fetch`,
 * names a product by its key (`external_id`, fixed by 17.1) and never by its id, which differs between test and live, and checks each webhook's
 * signature on the raw body.
 */
export class CreemGateway implements PaymentGateway {
  /** `creem` for the live store and `creem-test` for the test store: each store is a gateway of its own to the service (17.15). */
  readonly name: string
  /** Creem takes no price below $1.00 (17.1): the service cuts a discount there. */
  readonly lowestPaymentCents = LOWEST_PRICE_CENTS
  readonly changesWhileDiscounted = PLAN_CHANGE_WHILE_DISCOUNTED
  readonly mode: PaymentMode
  private readonly apiUrl: string

  constructor(
    private readonly settings: CreemSettings,
    private readonly send: typeof fetch = fetch
  ) {
    this.name = CREEM_GATEWAY[settings.environment]
    this.apiUrl = settings.apiUrl ?? CREEM_API_URL[settings.environment]
    this.mode = settings.environment
  }

  /**
   * Creem keeps a product's price itself (the store's file, `deploy/creem`): a price is known there when the product of its key has that amount
   * and currency, and refused otherwise, with what to change first, so that the service never shows a price the gateway does not take.
   */
  async makePrice(price: PriceToMake): Promise<MadePrice> {
    const plan = { planId: price.planId, period: price.period }
    const product = await this.productOf(plan)
    if (product.price !== price.amountCents || product.currency !== price.currency) {
      throw new GatewayRefused(
        `the store sells ${productKeyOf(plan)} at ${String(product.price)} ${String(product.currency)}, not ${String(price.amountCents)} ${price.currency}: change creem.catalog.json and apply it first`
      )
    }
    return { gateway: this.name, gatewayPriceId: product.id }
  }

  async startCheckout(checkout: CheckoutToMake): Promise<MadeCheckout> {
    const product =
      checkout.testOffer === null
        ? await this.pricedProductOf(checkout)
        : await this.dailyProductOf(checkout.testOffer, checkout.planId)
    const discountCode =
      checkout.discount === undefined ? null : await this.makeDiscount(product, checkout, checkout.discount)
    const answer = checkoutAnswerSchema.parse(
      await this.call('POST', '/v1/checkouts', {
        request_id: checkout.checkoutId,
        product_id: product.id,
        ...(discountCode !== null && { discount_code: discountCode }),
        ...(checkout.email !== null && { customer: { email: checkout.email } }),
        success_url: checkout.returnUrl,
        metadata: { [CHECKOUT_ID_KEY]: checkout.checkoutId }
      })
    )
    const mode = modeOf(answer.mode, this.settings.environment)
    if (mode !== this.settings.environment)
      throw new GatewayRefused(`the store answered a checkout of the ${mode} mode`)
    return { url: answer.checkout_url, mode }
  }

  /**
   * The discount of one checkout, made at Creem under a random code of its own (the checkout's field for a code cannot be hidden, 17.1, so the code
   * must not be guessable and must give nothing but this): bound to the checkout's product, for one use, ending with the checkout's hold, in cents
   * off exactly as the buyer was told. A discount that would take the payment below the lowest price is refused and never asked. A discount left
   * by a checkout that failed is harmless: it ends within the hour and can be used once, for that product.
   */
  private async makeDiscount(product: CreemProduct, plan: PricedPlan, discount: CheckoutDiscount): Promise<string> {
    if (discount.offCents < 1 || plan.amountCents - discount.offCents < this.lowestPaymentCents) {
      throw new GatewayRefused('the discount would take the payment below the lowest price the store takes')
    }
    const code = `QF${randomBytes(GATEWAY_CODE_BYTES).toString('hex').toUpperCase()}`
    const months = discount.payments === null ? null : discount.payments * MONTHS_OF_A_PAYMENT[plan.period]
    discountAnswerSchema.parse(
      await this.call('POST', '/v1/discounts', {
        name: 'Quaerentor promo code',
        code,
        type: 'fixed',
        amount: discount.offCents,
        currency: plan.currency,
        duration: discount.payments === null ? 'forever' : discount.payments === 1 ? 'once' : 'repeating',
        ...(months !== null && months > MONTHS_OF_A_PAYMENT[plan.period] && { duration_in_months: months }),
        max_redemptions: 1,
        expiry_date: discount.expiresAt.toISOString(),
        applies_to_products: [product.id]
      })
    )
    return code
  }

  async changePlan(subscriptionId: string, plan: PricedPlan, charge: ChangeCharge): Promise<GatewaySubscription> {
    // A subscription of a daily product of the test store changes to the daily product of the other plan, so that it goes on renewing every day
    const daily = await this.dailyOfferOf(subscriptionId)
    const product = daily === null ? await this.pricedProductOf(plan) : await this.dailyProductOf(daily, plan.planId)
    return this.subscriptionAnswer(
      await this.call('POST', `/v1/subscriptions/${encodeURIComponent(subscriptionId)}/upgrade`, {
        product_id: product.id,
        update_behavior: UPDATE_BEHAVIOR[charge]
      })
    )
  }

  async cancel(subscriptionId: string, when: CancelWhen): Promise<GatewaySubscription> {
    return this.subscriptionAnswer(
      await this.call('POST', `/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, CANCEL_MODE[when])
    )
  }

  async readSubscription(subscriptionId: string): Promise<GatewaySubscription | null> {
    const found = await this.storedSubscription(subscriptionId)
    return found === null ? null : subscriptionOf(found, this.settings.environment)
  }

  /** The ids of the subscriptions of the store, from its list of subscriptions, every page; a page that cannot be read refuses the whole. */
  async subscriptionIds(): Promise<readonly string[]> {
    const ids: string[] = []
    await this.eachPage('/v1/subscriptions/search', subscriptionsPageSchema, ({ items }) => {
      for (const { id } of items) ids.push(id)
    })
    return ids
  }

  /**
   * The subscriptions with a payment refunded or charged back, from the list of transactions: Creem's documentation does not say that a refund or a
   * dispute changes the subscription itself, so its transactions are where a lost webhook of either shows. A partial refund is no loss.
   */
  async paymentLosses(): Promise<ReadonlyMap<string, PaymentLoss>> {
    const losses = new Map<string, PaymentLoss>()
    await this.eachPage('/v1/transactions/search', transactionsPageSchema, ({ items }) => {
      for (const { subscription, status } of items) {
        const loss = TRANSACTION_LOSS[status ?? '']
        if (typeof subscription !== 'string' || subscription === '' || loss === undefined) continue
        // A dispute wins over a refund of the same subscription
        if (losses.get(subscription) !== GATEWAY_EVENT.Disputed) losses.set(subscription, loss)
      }
    })
    return losses
  }

  /** Reads a list page after page, whole: a page that cannot be read, is not a page, or a list longer than what is read is a `GatewayRefused`. */
  private async eachPage<Page extends { pagination: { next_page: number | null } }>(
    path: string,
    schema: z.ZodType<Page>,
    take: (page: Page) => void
  ): Promise<void> {
    let page: number | null = 1
    for (let read = 0; page !== null; read++) {
      if (read === LIST_MOST_PAGES) throw new GatewayRefused(`the list ${path} is longer than what is read`)
      const answer = schema.safeParse(
        await this.call('GET', `${path}?page_number=${String(page)}&page_size=${String(LIST_PAGE_SIZE)}`)
      )
      if (!answer.success) throw new GatewayRefused(`the answer of ${path} is not a page`)
      take(answer.data)
      page = answer.data.pagination.next_page
    }
  }

  async customerPage(customerId: string, subscriptionId: string): Promise<MadeCustomerPage> {
    const answer = customerPageAnswerSchema.safeParse(
      await this.call('POST', '/v1/customers/billing', { customer_id: customerId, subscription_id: subscriptionId })
    )
    if (!answer.success) throw new GatewayRefused("the answer is not the customer's page")
    return { url: answer.data.customer_portal_link }
  }

  readEvent(rawBody: Buffer, headers: Readonly<Record<string, string | undefined>>): GatewayEvent {
    if (this.settings.webhookSecret === '') throw new EventRefused('no secret of the webhook is set')
    const signature = headers[CREEM_SIGNATURE_HEADER] ?? ''
    const given = /^[0-9a-f]{64}$/i.test(signature) ? Buffer.from(signature, 'hex') : Buffer.alloc(0)
    const expected = digestOf(this.settings.webhookSecret, rawBody)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new EventRefused('the signature does not hold')
    }
    let body: unknown
    try {
      body = JSON.parse(rawBody.toString('utf8'))
    } catch {
      throw new EventRefused('the body is not JSON')
    }
    const event = creemEventSchema.safeParse(body)
    if (!event.success) throw new EventRefused('the body is not an event')
    const { id, eventType, created_at: createdAt, object } = event.data
    const kind = kindOfEvent(eventType)
    const subscription = subscriptionOfEvent(eventType, object, this.settings.environment, kind)
    const mode = modeOf(object.mode, this.settings.environment)
    // The secret holds, but the event says another mode: a test event never reaches the live handling, nor the other way round
    if (mode !== this.settings.environment || (subscription !== null && subscription.mode !== mode)) {
      throw new EventRefused(`an event of the other mode reached the ${this.settings.environment} route`)
    }
    return {
      id,
      kind,
      gatewayKind: eventType,
      occurredAt: new Date(createdAt),
      mode,
      subscription,
      payment: paymentOfEvent(eventType, object, kind)
    }
  }

  async testEvent(subscriptionId: string, kind: TestEventKind, at: Date): Promise<SignedCall> {
    if (this.settings.environment !== PAYMENT_MODE.Test)
      throw new GatewayRefused('events are made for the test store only')
    const found = await this.storedSubscription(subscriptionId)
    if (found === null) throw new GatewayRefused(`the test store has no subscription ${subscriptionId}`)
    const { eventType, status } = TEST_EVENT_OF[kind]
    const subscription: CreemSubscription = { ...found, ...(status !== undefined && { status }) }
    if (kind === TEST_EVENT.Renewal) {
      const end = subscription.current_period_end_date
      const product = typeof subscription.product === 'object' ? subscription.product : null
      const from = end === null || end === undefined ? at : new Date(end)
      subscription['current_period_start_date'] = from.toISOString()
      subscription.current_period_end_date = renewedEnd(from, product?.billing_period).toISOString()
    }
    const id = `${MADE_HERE}${randomUUID()}`
    const object =
      kind === TEST_EVENT.Refund || kind === TEST_EVENT.Dispute
        ? {
            id: `${MADE_HERE}${kind}-${randomUUID()}`,
            object: kind === TEST_EVENT.Refund ? 'refund' : 'dispute',
            ...(kind === TEST_EVENT.Refund && { status: 'succeeded', reason: 'requested_by_customer' }),
            subscription,
            customer: subscription.customer,
            metadata: subscription.metadata,
            created_at: at.getTime(),
            mode: PAYMENT_MODE.Test
          }
        : subscription
    const body = Buffer.from(JSON.stringify({ id, eventType, created_at: at.getTime(), object }))
    return { body, headers: { [CREEM_SIGNATURE_HEADER]: digestOf(this.settings.webhookSecret, body).toString('hex') } }
  }

  /** The daily product of the test store that sells a plan as an offer; refused in the live store, and for a plan the offer has no product of. */
  private async dailyProductOf(offer: TestOffer, planId: string): Promise<CreemProduct> {
    const key = TEST_DAILY_KEY[offer][planId]
    const told = TEST_DAILY_PRODUCTS.find((each) => each.offer === offer && each.planId === planId)
    if (this.settings.environment !== PAYMENT_MODE.Test || key === undefined || told === undefined) {
      throw new GatewayRefused(`no daily product of the test store sells ${planId}`)
    }
    const product = await this.productByKey(key)
    if (product.price !== told.amountCents || product.billing_period !== DAILY_PERIOD) {
      throw new GatewayRefused(`the test store's price of ${key} is not the one the service shows`)
    }
    return product
  }

  /** The offer of the daily product that a subscription of the test store pays for; nothing for a plan's own product, and always in live. */
  private async dailyOfferOf(subscriptionId: string): Promise<TestOffer | null> {
    if (this.settings.environment !== PAYMENT_MODE.Test) return null
    const product = (await this.storedSubscription(subscriptionId))?.product
    if (typeof product !== 'object' || product === null) return null
    return soldByKey(product.external_id, this.settings.environment)?.testOffer ?? null
  }

  /** A subscription as Creem answers it, in its own shape; nothing when Creem does not know it. */
  private async storedSubscription(subscriptionId: string): Promise<CreemSubscription | null> {
    const answer = await this.call(
      'GET',
      `/v1/subscriptions?subscription_id=${encodeURIComponent(subscriptionId)}`,
      undefined,
      true
    )
    if (answer === null) return null
    const found = creemSubscriptionSchema.safeParse(answer)
    if (!found.success) throw new GatewayRefused('the answer is not a subscription')
    return found.data
  }

  /** The product of a plan at the price the service shows: refused when the store sells it at another price, currency or period. */
  private async pricedProductOf(plan: PricedPlan): Promise<CreemProduct> {
    const product = await this.productOf(plan)
    if (
      product.price !== plan.amountCents ||
      product.currency !== plan.currency ||
      product.billing_period !== BILLING_PERIOD[plan.period]
    ) {
      throw new GatewayRefused(`the store's price of ${productKeyOf(plan)} is not the one the service shows`)
    }
    return product
  }

  /** The product of a plan and a period, by its key: refused when the store has none, or only an archived one. */
  private productOf(plan: PlanAndPeriod): Promise<CreemProduct> {
    return this.productByKey(productKeyOf(plan))
  }

  private async productByKey(key: string): Promise<CreemProduct> {
    const answer = productsSchema.parse(
      await this.call('GET', `/v1/products/search?external_id=${encodeURIComponent(key)}&status=active&page_size=10`)
    )
    const product = answer.items.find((item) => item.external_id === key && item.status !== 'archived')
    if (product === undefined) throw new GatewayRefused(`the store has no product ${key}`)
    return product
  }

  private subscriptionAnswer(answer: unknown): GatewaySubscription {
    const parsed = creemSubscriptionSchema.safeParse(answer)
    if (!parsed.success) throw new GatewayRefused('the answer is not a subscription')
    return subscriptionOf(parsed.data, this.settings.environment)
  }

  /** One call of Creem's API; a refusal, a timeout or an answer that is not JSON is a `GatewayRefused`, and a 404 nothing where it is asked for. */
  private async call(method: string, path: string, body?: unknown, notFoundIsNull = false): Promise<unknown> {
    let response: Response
    try {
      response = await this.send(`${this.apiUrl}${path}`, {
        method,
        headers: {
          'x-api-key': this.settings.apiKey,
          ...(body !== undefined && { 'content-type': 'application/json' })
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(CREEM_TIMEOUT_MS)
      })
    } catch (error) {
      throw new GatewayRefused(`Creem was not reached: ${describeError(error)}`, { cause: error })
    }
    if (notFoundIsNull && response.status === 404) return null
    const answer: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const message = errorSchema.safeParse(answer)
      const said = message.success ? [message.data.message ?? ''].flat().join('; ') : ''
      throw new GatewayRefused(
        `Creem answered ${String(response.status)}${said === '' ? '' : `: ${said.slice(0, 200)}`}`
      )
    }
    if (answer === null) throw new GatewayRefused('Creem answered no JSON')
    return answer
  }
}
