import { BUYING, PAYMENT_MODE, type PaymentMode, PLAN_PERIOD, type PlanPeriod } from '@quaerentor/contracts'
import type { Notice } from '@quaerentor/kernel'
import { BillingNotices, NO_NOTICES } from '../../src/billing/application/billing-notices.js'
import type { EventOutcome } from '../../src/billing/application/billing-store.js'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import type { StoredPrice } from '../../src/billing/application/plan-catalog.js'
import { Subscriptions } from '../../src/billing/application/subscriptions.js'
import { type FakeDelivery, FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { MemoryBilling } from './memory-billing.js'
import { MemoryCatalog } from './memory-catalog.js'

// The subscriptions over a store, a fake gateway and a catalog in memory, with a notifier that keeps what it is told: what the tests of the notices and
// of the payments (task 17.8) drive.

export const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com' }
export const ADMIN = '00000000-0000-4000-8000-0000000000aa'
export const START = new Date('2027-01-10T12:00:00Z')
export const DAY_MS = 24 * 60 * 60 * 1000

/** A notifier that keeps what it is told, once for each key, as the real one does. */
export class Told {
  readonly notices: { userId: string; notice: Notice }[] = []
  fails = false
  private gate: Promise<void> | null = null

  /** Makes each notice wait, as a notifier that is slow does, until the returned function is called. */
  hold(): () => void {
    let release = (): void => undefined
    this.gate = new Promise((resolve) => {
      release = resolve
    })
    return release
  }

  async tell(userId: string, notice: Notice): Promise<void> {
    if (this.fails) throw new Error('the notifier is down')
    await this.gate
    const again = notice.key !== undefined && this.notices.some((each) => each.notice.key === notice.key)
    if (!again) this.notices.push({ userId, notice })
  }

  kinds(): string[] {
    return this.notices.map(({ notice }) => notice.kind)
  }
}

export function setup(options: { mode?: PaymentMode; telling?: boolean } = {}): {
  subscriptions: Subscriptions
  store: MemoryBilling
  fake: FakePaymentGateway
  told: Told
  warnings: string[]
  deliver: (delivery: FakeDelivery) => Promise<EventOutcome | null>
  buy: (planId?: string, period?: PlanPeriod) => Promise<string>
} {
  const clock = { now: () => START }
  const store = new MemoryBilling()
  const catalog = new MemoryCatalog([
    { id: 'free', name: 'Free' },
    { id: 'plus', name: 'Plus', prices: [300, 1800] },
    { id: 'pro', name: 'Pro', prices: [700, 4200] }
  ])
  const prices = {
    currentPrice: (planId: string, period: PlanPeriod): Promise<StoredPrice | null> =>
      Promise.resolve(
        catalog.prices.find(
          (price) => price.planId === planId && price.period === period && !catalog.retired.has(price.id)
        ) ?? null
      ),
    priceById: (id: string) => catalog.priceById(id)
  }
  const mode = options.mode ?? PAYMENT_MODE.Live
  const fake = new FakePaymentGateway(clock, 'secret', mode)
  for (const price of catalog.prices) fake.sell(price, price.amountCents)
  const buying = new BuyingSwitch(
    store,
    { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) },
    clock,
    true
  )
  const told = new Told()
  const warnings: string[] = []
  let ids = 0
  const subscriptions = new Subscriptions(
    store,
    fake,
    prices,
    buying,
    { mode, returnUrl: 'https://quaerentor.test/plans?checkout=done' },
    clock,
    () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    { warn: (message) => void warnings.push(message) },
    null,
    // The live store tells the users; the test store is given no notifier and tells nobody
    options.telling === false
      ? NO_NOTICES
      : new BillingNotices(told, { warn: (message) => void warnings.push(message) })
  )
  const deliver = async (delivery: FakeDelivery): Promise<EventOutcome | null> =>
    subscriptions.handle(await subscriptions.receive(delivery.body, delivery.headers))
  const buy = async (planId = 'plus', period: PlanPeriod = PLAN_PERIOD.Month): Promise<string> => {
    await store.saveBuying(BUYING.Everyone, null, ADMIN, START)
    const checkout = await subscriptions.startCheckout(ANN, { planId, period })
    if (!checkout.ok) throw new Error(checkout.error)
    const checkoutId = fake.checkoutIds().at(-1) ?? ''
    await deliver(fake.pay(checkoutId))
    return fake.subscriptionOfCheckout(checkoutId)?.subscriptionId ?? ''
  }
  return { subscriptions, store, fake, told, warnings, deliver, buy }
}
