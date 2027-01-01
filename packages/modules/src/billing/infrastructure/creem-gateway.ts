import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { LOWEST_PRICE_CENTS, PAYMENT_MODE, PLAN_PERIOD, type PaymentMode } from '@quaerentor/contracts'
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
  GatewayRefused,
  type GatewayEvent,
  type GatewaySubscription,
  type MadeCheckout,
  type MadePrice,
  type PaymentGateway,
  type PlanAndPeriod,
  type PricedPlan,
  type PriceToMake
} from '../application/payment-gateway.js'
import {
  BILLING_PERIOD,
  CHECKOUT_ID_KEY,
  CREEM,
  CREEM_SIGNATURE_HEADER,
  type CreemProduct,
  creemEventSchema,
  creemProductSchema,
  creemSubscriptionSchema,
  kindOfEvent,
  modeOf,
  productKeyOf,
  subscriptionOf,
  subscriptionOfEvent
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

const productsSchema = z.looseObject({ items: z.array(creemProductSchema) })
const discountAnswerSchema = z.looseObject({ id: z.string().min(1) })
const checkoutAnswerSchema = z.looseObject({ checkout_url: z.url(), mode: z.string().optional() })
const errorSchema = z.looseObject({ message: z.union([z.string(), z.array(z.string())]).optional() })

const digestOf = (secret: string, body: Buffer): Buffer => createHmac('sha256', secret).update(body).digest()

/**
 * The adapter of Creem (record 0009): the only code that knows Creem's API, its names and its states. It speaks to Creem's REST API with `fetch`,
 * names a product by its key (`external_id`, fixed by 17.1) and never by its id, which differs between test and live, and checks each webhook's
 * signature on the raw body.
 */
export class CreemGateway implements PaymentGateway {
  readonly name = CREEM
  /** Creem takes no price below $1.00 (17.1): the service cuts a discount there. */
  readonly lowestPaymentCents = LOWEST_PRICE_CENTS
  readonly changesWhileDiscounted = PLAN_CHANGE_WHILE_DISCOUNTED
  private readonly apiUrl: string

  constructor(
    private readonly settings: CreemSettings,
    private readonly send: typeof fetch = fetch
  ) {
    this.apiUrl = settings.apiUrl ?? CREEM_API_URL[settings.environment]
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
    return { gateway: CREEM, gatewayPriceId: product.id }
  }

  async startCheckout(checkout: CheckoutToMake): Promise<MadeCheckout> {
    const product = await this.pricedProductOf(checkout)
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
    return { url: answer.checkout_url, mode: modeOf(answer.mode, this.settings.environment) }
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
    const product = await this.pricedProductOf(plan)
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
    const answer = await this.call(
      'GET',
      `/v1/subscriptions?subscription_id=${encodeURIComponent(subscriptionId)}`,
      undefined,
      true
    )
    return answer === null ? null : this.subscriptionAnswer(answer)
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
    return {
      id,
      kind,
      gatewayKind: eventType,
      occurredAt: new Date(createdAt),
      mode: modeOf(object.mode, this.settings.environment),
      subscription: subscriptionOfEvent(eventType, object, this.settings.environment, kind)
    }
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
  private async productOf(plan: PlanAndPeriod): Promise<CreemProduct> {
    const key = productKeyOf(plan)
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
