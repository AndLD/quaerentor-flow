import { createHmac, randomUUID } from 'node:crypto'

// A stand-in for Creem's REST API and its webhooks, for the tests of the adapter.
//
// NOT RECORDED: every shape here is taken from Creem's documentation (docs.creem.io, "Webhooks", "Create checkout", "Upgrade subscription",
// "Cancel subscription", "Get subscription", "Search products", read on 2027-01-01), not from a call of the test store. They are replaced by the
// payloads that the test payments of 17.1 record, once the owner has made them (the log of 17.3 lists what waits for them).

/**
 * The products of the test store, by their keys, as 17.1 made them (`deploy/creem/creem.catalog.json`), and its daily products alone
 * (`creem.test-only.catalog.json`), which a stub of the live store does not sell.
 */
export const CREEM_PRODUCTS = [
  { id: 'prod_plus_monthly', external_id: 'plus-monthly', price: 300, billing_period: 'every-month' },
  { id: 'prod_plus_yearly', external_id: 'plus-yearly', price: 1800, billing_period: 'every-year' },
  { id: 'prod_pro_monthly', external_id: 'pro-monthly', price: 700, billing_period: 'every-month' },
  { id: 'prod_pro_yearly', external_id: 'pro-yearly', price: 4200, billing_period: 'every-year' },
  { id: 'prod_test_daily_small', external_id: 'test-daily-small', price: 100, billing_period: 'every-day' },
  { id: 'prod_test_daily_big', external_id: 'test-daily-big', price: 200, billing_period: 'every-day' },
  { id: 'prod_test_daily_trial', external_id: 'test-daily-trial', price: 100, billing_period: 'every-day' }
].map((product) => ({
  ...product,
  object: 'product',
  currency: 'USD',
  billing_type: 'recurring',
  status: 'active',
  tax_mode: 'inclusive',
  mode: 'test'
}))

/** The mode a stub answers in: the test store's, or the live store's for the tests of the other mode. */
type Mode = 'test' | 'live'

const isDaily = (product: { billing_period: string }): boolean => product.billing_period === 'every-day'

type Product = (typeof CREEM_PRODUCTS)[number]

interface Subscription {
  id: string
  object: 'subscription'
  status: string
  product: Product
  customer: { id: string; object: 'customer'; email: string; mode: Mode }
  current_period_start_date: string
  current_period_end_date: string
  canceled_at: string | null
  metadata: Record<string, unknown>
  mode: Mode
}

interface Checkout {
  id: string
  request_id: string
  product: Product
  email: string
  metadata: Record<string, unknown>
  /** The code of the discount the checkout was made with (task 17.5). */
  discount_code: string | null
}

/** A discount as the service made it at the stub (task 17.5), by the body of the call, which the tests read. */
export interface CreemDiscount {
  id: string
  code: string
  type: string
  amount: number
  currency: string
  duration: string
  duration_in_months?: number
  max_redemptions: number
  expiry_date: string
  applies_to_products: string[]
}

/** The kinds of Creem's events that the stub sends, by the service's kind of each (record 0009). */
export const CREEM_EVENT_OF = {
  paid: 'subscription.paid',
  paymentFailed: 'subscription.past_due',
  cancelled: 'subscription.scheduled_cancel',
  ended: 'subscription.canceled',
  refunded: 'refund.created',
  disputed: 'dispute.created',
  updated: 'subscription.update'
} as const

const DAY_MS = 24 * 60 * 60 * 1000

/** A call of the stub to the service, as Creem signs it. */
export interface CreemDelivery {
  readonly body: Buffer
  readonly headers: Readonly<Record<string, string>>
  readonly eventId: string
}

/** Creem's API in memory: the products of the test store, the checkouts, the subscriptions, and the signed events of each. */
export class CreemStub {
  readonly calls: { method: string; path: string; body: unknown }[] = []
  readonly checkouts = new Map<string, Checkout>()
  /** The discounts made, by their codes. */
  readonly discounts = new Map<string, CreemDiscount>()
  readonly subscriptions = new Map<string, Subscription>()
  /** A status and a message that the next call is answered with, instead of its answer. */
  failNext: { status: number; message: string } | null = null
  /** A part of a path: every call whose path holds it is answered 503, until it is set to nothing. */
  failPath: string | null = null
  /** How many transactions a page of the list holds, whatever a call asks for; and the page whose call is answered 503, for a list read in part. */
  transactionsPerPage = 100
  failListPage: number | null = null
  /** The status of the transaction of a subscription when it is not `paid`: a refund and a dispute leave it here, whatever of them is delivered. */
  readonly transactionStatus = new Map<string, string>()

  // No parameter property: the end-to-end backend loads this file as Node strips its types, which takes none
  readonly secret: string
  private readonly now: () => Date
  /** The mode it answers in; field by field, so that Node runs the file by type stripping in the end-to-end backend (17.15). */
  readonly mode: Mode

  constructor(secret: string, now: () => Date = () => new Date(), mode: Mode = 'test') {
    this.secret = secret
    this.now = now
    this.mode = mode
  }

  /** The products this store sells: a live store has no daily product. */
  private get products(): Product[] {
    return CREEM_PRODUCTS.filter((product) => this.mode === 'test' || !isDaily(product)).map((product) => ({
      ...product,
      mode: this.mode
    }))
  }

  /** The stub as `fetch`, for the adapter. */
  readonly send = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const method = init?.method ?? 'GET'
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    this.calls.push({ method, path: `${url.pathname}${url.search}`, body })
    if (new Headers(init?.headers).get('x-api-key') === null) return Promise.resolve(answer(403, { message: 'No key' }))
    if (this.failPath !== null && url.pathname.includes(this.failPath)) {
      return Promise.resolve(answer(503, { message: 'down' }))
    }
    if (this.failNext !== null) {
      const { status, message } = this.failNext
      this.failNext = null
      return Promise.resolve(answer(status, { message }))
    }
    return Promise.resolve(this.route(method, url, body as Record<string, unknown>))
  }

  private route(method: string, url: URL, body: Record<string, unknown>): Response {
    if (method === 'GET' && url.pathname === '/v1/products/search') {
      const key = url.searchParams.get('external_id')
      return answer(200, {
        items: this.products.filter((product) => key === null || product.external_id === key),
        pagination: {
          total_records: this.products.length,
          total_pages: 1,
          current_page: 1,
          next_page: null,
          prev_page: null
        }
      })
    }
    if (method === 'POST' && url.pathname === '/v1/discounts') {
      const discount = body as unknown as CreemDiscount
      if (this.discounts.has(discount.code)) return answer(409, { message: 'Discount code exists' })
      this.discounts.set(discount.code, discount)
      return answer(200, { ...discount, id: `dis_${randomUUID()}`, object: 'discount', status: 'active', mode: 'test' })
    }
    if (method === 'POST' && url.pathname === '/v1/checkouts') {
      const product = this.products.find(({ id }) => id === body['product_id'])
      if (product === undefined) return answer(404, { message: 'Product not found' })
      const code = typeof body['discount_code'] === 'string' ? body['discount_code'] : null
      const discount = code === null ? undefined : this.discounts.get(code)
      if (code !== null && (discount === undefined || !discount.applies_to_products.includes(product.id))) {
        return answer(404, { message: 'Discount not found' })
      }
      const id = `ch_${randomUUID()}`
      const customer = body['customer'] as { email: string }
      this.checkouts.set(id, {
        id,
        request_id: String(body['request_id']),
        product,
        email: customer.email,
        metadata: body['metadata'] as Record<string, unknown>,
        discount_code: code
      })
      return answer(200, {
        id,
        object: 'checkout',
        mode: this.mode,
        status: 'pending',
        request_id: body['request_id'],
        product,
        checkout_url: `https://creem.io/${this.mode === 'test' ? 'test/' : ''}checkout/${product.id}/${id}`,
        success_url: body['success_url'],
        metadata: body['metadata']
      })
    }
    const change = /^\/v1\/subscriptions\/([^/]+)\/(upgrade|cancel)$/.exec(url.pathname)
    if (method === 'POST' && change !== null) {
      const subscription = this.subscriptions.get(decodeURIComponent(change[1] ?? ''))
      if (subscription === undefined) return answer(404, { message: 'Subscription not found' })
      if (change[2] === 'upgrade') {
        const product = this.products.find(({ id }) => id === body['product_id'])
        if (product === undefined) return answer(404, { message: 'Product not found' })
        subscription.product = product
      } else if (subscription.status !== 'canceled') {
        subscription.status = body['mode'] === 'immediate' ? 'canceled' : 'scheduled_cancel'
        subscription.canceled_at = this.now().toISOString()
      }
      return answer(200, subscription)
    }
    if (method === 'POST' && url.pathname === '/v1/customers/billing') {
      const subscription = this.subscriptions.get(
        typeof body['subscription_id'] === 'string' ? body['subscription_id'] : ''
      )
      if (subscription === undefined || subscription.customer.id !== body['customer_id']) {
        return answer(404, { message: 'Customer not found' })
      }
      return answer(200, {
        customer_portal_link: `https://creem.io/${this.mode === 'test' ? 'test/' : ''}my-orders/login/${subscription.customer.id}`,
        expires_at: new Date(this.now().getTime() + 60 * 60 * 1000).toISOString()
      })
    }
    if (method === 'GET' && url.pathname === '/v1/transactions/search') return this.transactions(url)
    if (method === 'GET' && url.pathname === '/v1/subscriptions/search') return this.subscriptionList(url)
    if (method === 'GET' && url.pathname === '/v1/subscriptions') {
      const subscription = this.subscriptions.get(url.searchParams.get('subscription_id') ?? '')
      return subscription === undefined ? answer(404, { message: 'Subscription not found' }) : answer(200, subscription)
    }
    return answer(404, { message: 'Not found' })
  }

  /**
   * A page of Creem's list of transactions as its documentation shows it (NOT RECORDED): one invoice of each subscription, and a payment with no
   * subscription, which is a one-time purchase.
   */
  private transactions(url: URL): Response {
    const page = Number(url.searchParams.get('page_number') ?? '1')
    if (page === this.failListPage) return answer(503, { message: 'down' })
    const all = [
      ...[...this.subscriptions.keys()].map((id) => ({
        id: `tran_${id}`,
        object: 'transaction',
        type: 'invoice',
        subscription: id
      })),
      { id: 'tran_once', object: 'transaction', type: 'payment', subscription: null }
    ]
    const pages = Math.ceil(all.length / this.transactionsPerPage)
    const from = (page - 1) * this.transactionsPerPage
    return answer(200, {
      items: all.slice(from, from + this.transactionsPerPage).map((each) => ({
        ...each,
        mode: this.mode,
        status: this.transactionStatus.get(String(each.subscription)) ?? 'paid'
      })),
      pagination: {
        total_records: all.length,
        total_pages: pages,
        current_page: page,
        next_page: page < pages ? page + 1 : null,
        prev_page: page > 1 ? page - 1 : null
      }
    })
  }

  /** A page of Creem's list of subscriptions (NOT RECORDED: the path is the one of Creem's SDK, the items are its subscriptions). */
  private subscriptionList(url: URL): Response {
    const page = Number(url.searchParams.get('page_number') ?? '1')
    if (page === this.failListPage) return answer(503, { message: 'down' })
    const all = [...this.subscriptions.values()]
    const pages = Math.ceil(all.length / this.transactionsPerPage)
    const from = (page - 1) * this.transactionsPerPage
    return answer(200, {
      items: all.slice(from, from + this.transactionsPerPage),
      pagination: {
        total_records: all.length,
        total_pages: pages,
        current_page: page,
        next_page: page < pages ? page + 1 : null,
        prev_page: page > 1 ? page - 1 : null
      }
    })
  }

  /** The buyer pays a checkout: its subscription is made, and the stub answers `checkout.completed` as the documentation shows it. */
  pay(checkoutId: string): CreemDelivery {
    const checkout =
      this.checkouts.get(checkoutId) ?? [...this.checkouts.values()].find((each) => each.request_id === checkoutId)
    if (checkout === undefined) throw new Error(`No checkout ${checkoutId}`)
    const now = this.now()
    const days = daysOf(checkout.product)
    const subscription: Subscription = {
      id: `sub_${randomUUID()}`,
      object: 'subscription',
      status: 'active',
      product: checkout.product,
      customer: { id: `cust_${checkout.email}`, object: 'customer', email: checkout.email, mode: this.mode },
      current_period_start_date: now.toISOString(),
      current_period_end_date: new Date(now.getTime() + days * DAY_MS).toISOString(),
      canceled_at: null,
      metadata: checkout.metadata,
      mode: this.mode
    }
    this.subscriptions.set(subscription.id, subscription)
    return this.deliver('checkout.completed', {
      id: checkout.id,
      object: 'checkout',
      request_id: checkout.request_id,
      order: {
        id: `ord_${randomUUID()}`,
        object: 'order',
        amount: checkout.product.price,
        currency: 'USD',
        status: 'paid'
      },
      product: checkout.product,
      units: 1,
      customer: subscription.customer,
      subscription: { ...subscription, product: checkout.product.id, customer: subscription.customer.id },
      custom_fields: [],
      status: 'completed',
      metadata: checkout.metadata,
      mode: this.mode
    })
  }

  /** The subscription made from a checkout of the service, by the service's id of the checkout. */
  subscriptionOf(checkoutId: string): Subscription | undefined {
    return [...this.subscriptions.values()].find((each) => each.metadata['checkoutId'] === checkoutId)
  }

  /**
   * What happens next to a subscription, as the documentation shows each event: a payment renews it for a period, a failure leaves it past due,
   * and a refund and a dispute carry it inside their own object. `at` backdates the event, for the tests of the order.
   */
  happen(subscriptionId: string, eventType: string, at?: Date): CreemDelivery {
    const subscription = this.subscriptions.get(subscriptionId)
    if (subscription === undefined) throw new Error(`No subscription ${subscriptionId}`)
    const status = STATUS_AFTER[eventType]
    if (status !== undefined) subscription.status = status
    if (eventType === 'subscription.paid') {
      const days = daysOf(subscription.product)
      subscription.current_period_start_date = subscription.current_period_end_date
      subscription.current_period_end_date = new Date(
        new Date(subscription.current_period_end_date).getTime() + days * DAY_MS
      ).toISOString()
    }
    if (eventType === 'refund.created' || eventType === 'dispute.created') {
      this.transactionStatus.set(subscription.id, eventType === 'refund.created' ? 'refunded' : 'chargedBack')
      const transaction = { id: `tran_${randomUUID()}`, object: 'transaction', subscription: subscription.id }
      return this.deliver(
        eventType,
        {
          id: `${eventType === 'refund.created' ? 'ref' : 'disp'}_${randomUUID()}`,
          object: eventType === 'refund.created' ? 'refund' : 'dispute',
          ...(eventType === 'refund.created'
            ? {
                status: 'succeeded',
                refund_amount: subscription.product.price,
                refund_currency: 'USD',
                reason: 'requested_by_customer'
              }
            : { amount: subscription.product.price, currency: 'USD' }),
          transaction,
          subscription,
          checkout: { id: 'ch_any', object: 'checkout', metadata: subscription.metadata },
          customer: subscription.customer,
          created_at: (at ?? this.now()).getTime(),
          mode: this.mode
        },
        at
      )
    }
    // The documentation's subscription object carries its last transaction (NOT RECORDED: 17.15 records the real one)
    const last = eventType === 'subscription.paid' ? this.lastTransaction(subscription) : {}
    return this.deliver(eventType, { ...subscription, ...last }, at)
  }

  private lastTransaction(subscription: Subscription): Record<string, unknown> {
    const id = `tran_${randomUUID()}`
    return {
      last_transaction_id: id,
      last_transaction: {
        id,
        object: 'transaction',
        amount: subscription.product.price,
        amount_paid: subscription.product.price,
        currency: 'USD',
        status: 'paid',
        type: 'invoice'
      }
    }
  }

  private deliver(eventType: string, object: Record<string, unknown>, at?: Date): CreemDelivery {
    const eventId = `evt_${randomUUID()}`
    const body = Buffer.from(
      JSON.stringify({ id: eventId, eventType, created_at: (at ?? this.now()).getTime(), object })
    )
    return { body, headers: { 'creem-signature': this.sign(body) }, eventId }
  }

  sign(body: Buffer): string {
    return createHmac('sha256', this.secret).update(body).digest('hex')
  }
}

const STATUS_AFTER: Readonly<Record<string, string>> = {
  'subscription.paid': 'active',
  'subscription.past_due': 'past_due',
  'subscription.scheduled_cancel': 'scheduled_cancel',
  'subscription.canceled': 'canceled',
  'subscription.unpaid': 'unpaid'
}

/** The days of a product's period, as the stub counts them. */
const daysOf = (product: Product): number => (product.billing_period === 'every-year' ? 365 : isDaily(product) ? 1 : 30)

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}
