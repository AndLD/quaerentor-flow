import {
  BUYING,
  PAYMENT_MODE,
  PLAN_PERIOD,
  type PlanPeriod,
  PROMO_KIND,
  PROMO_SPAN,
  PROMO_STATE,
  type AdminPromoCode,
  type CreatePromoCode
} from '@quaerentor/contracts'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import type { StoredPrice } from '../../src/billing/application/plan-catalog.js'
import {
  MOST_MISSES_IN_ALL,
  MOST_MISSES_PER_USER,
  MISS_WINDOW_MS,
  PROMO_REFUSAL,
  PromoCodes,
  PromoGuessLimit
} from '../../src/billing/application/promo-codes.js'
import { PROMO_HOLD_GRACE_MS, PROMO_RESERVATION_MS } from '../../src/billing/application/promo-rules.js'
import { BILLING_REFUSAL, type BillingRefusal, Subscriptions } from '../../src/billing/application/subscriptions.js'
import { FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { MemoryBilling } from '../support/memory-billing.js'
import { MemoryCatalog } from '../support/memory-catalog.js'
import { MemoryPromos } from '../support/memory-promos.js'
import type { UserTagReader } from '../../src/user-tags/index.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com' }
const BOB = { id: '00000000-0000-4000-8000-00000000000b', email: 'bob@example.com' }
const CAT = { id: '00000000-0000-4000-8000-00000000000c', email: 'cat@example.com' }
const ADMIN = '00000000-0000-4000-8000-0000000000aa'
const START = new Date('2027-01-10T12:00:00Z')
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

const noTags: UserTagReader = {
  tagsOf: () => Promise.resolve([]),
  all: () => Promise.resolve([])
}

/** A code as an admin makes it: half off the first payment, with nothing else limited, unless a test says otherwise. */
const codeOf = (change: Partial<CreatePromoCode> = {}): CreatePromoCode => ({
  code: 'SPRING',
  kind: PROMO_KIND.Percent,
  value: 50,
  span: PROMO_SPAN.First,
  payments: null,
  expiresAt: null,
  maxUses: null,
  note: '',
  ...change
})

/** The promo codes over memory stores and a fake gateway, and what a test drives them by. */
interface Setup {
  readonly promos: PromoCodes
  readonly promoStore: MemoryPromos
  readonly subscriptions: Subscriptions
  readonly store: MemoryBilling
  readonly fake: FakePaymentGateway
  readonly warnings: string[]
  readonly open: () => Promise<void>
  readonly make: (change?: Partial<CreatePromoCode>) => Promise<AdminPromoCode>
  /** A user starts a checkout with a code and, unless `pay` is false, pays it. */
  readonly buy: (
    user: { id: string; email: string },
    code: string | undefined,
    pay?: boolean,
    planId?: string,
    period?: PlanPeriod
  ) => Promise<{ ok: true; value: { url: string }; checkoutId: string } | { ok: false; error: BillingRefusal }>
  readonly later: (ms: number) => void
}

function setup(options: { lowest?: number; withPromos?: boolean } = {}): Setup {
  let now = START
  const clock = { now: () => now }
  const store = new MemoryBilling()
  const promoStore = new MemoryPromos()
  store.promos = promoStore
  const catalog = new MemoryCatalog([
    { id: 'free', name: 'Free' },
    { id: 'plus', name: 'Plus', prices: [300, 1800] },
    { id: 'pro', name: 'Pro', prices: [700, 4200] }
  ])
  const prices = {
    currentPrice: (planId: string, period: PlanPeriod): Promise<StoredPrice | null> =>
      Promise.resolve(catalog.prices.find((price) => price.planId === planId && price.period === period) ?? null),
    priceById: (id: string) => catalog.priceById(id)
  }
  const fake = new FakePaymentGateway(clock, 'secret', PAYMENT_MODE.Live)
  for (const price of catalog.prices) fake.sell(price, price.amountCents)
  let ids = 0
  const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
  const promos = new PromoCodes(promoStore, clock, newId, options.lowest ?? 100)
  const warnings: string[] = []
  const subscriptions = new Subscriptions(
    store,
    fake,
    prices,
    new BuyingSwitch(store, noTags, clock, true),
    { mode: PAYMENT_MODE.Live, returnUrl: 'https://quaerentor.test/plans?checkout=done' },
    clock,
    newId,
    { warn: (message) => void warnings.push(message) },
    options.withPromos === false ? null : promos
  )
  return {
    promos,
    promoStore,
    subscriptions,
    store,
    fake,
    warnings,
    open: (): Promise<void> => store.saveBuying(BUYING.Everyone, null, ADMIN, START),
    make: async (change: Partial<CreatePromoCode> = {}) => {
      const made = await promos.create(codeOf(change), ADMIN)
      if (!made.ok) throw new Error(made.error)
      return made.value
    },
    /** A user starts a checkout with a code and, when `pay`, pays it. */
    buy: async (
      user: typeof ANN,
      code: string | undefined,
      pay = true,
      planId = 'plus',
      period: PlanPeriod = PLAN_PERIOD.Month
    ) => {
      const started = await subscriptions.startCheckout(user, { planId, period }, code)
      if (!started.ok) return started
      const checkoutId = fake.checkoutIds().at(-1) ?? ''
      if (pay) {
        const { body, headers } = fake.pay(checkoutId)
        await subscriptions.handle(await subscriptions.receive(body, headers))
      }
      return { ...started, checkoutId }
    },
    later: (ms: number): void => {
      now = new Date(now.getTime() + ms)
    }
  }
}

describe('the promo codes an admin makes', () => {
  it('are kept in capitals, listed with their rule and their state, and not made twice by one name', async () => {
    const { promos, make } = setup()
    const made = await make({ code: 'SPRING', note: 'the newsletter' })
    expect(made).toMatchObject({
      code: 'SPRING',
      kind: PROMO_KIND.Percent,
      value: 50,
      state: PROMO_STATE.Active,
      uses: 0,
      reserved: 0,
      note: 'the newsletter'
    })
    expect((await promos.create(codeOf(), ADMIN)).ok).toBe(false)
    expect((await promos.list()).codes.map(({ code }) => code)).toEqual(['SPRING'])
  })

  it('change in what may change, and a missing one changes nothing', async () => {
    const { promos, make, open } = setup()
    await open()
    const { id } = await make()
    expect(await promos.change(id, { active: false })).toMatchObject({ active: false, state: PROMO_STATE.Disabled })
    expect(await promos.change(id, { active: true, maxUses: 5, note: 'n' })).toMatchObject({
      state: PROMO_STATE.Active,
      maxUses: 5,
      note: 'n'
    })
    expect(await promos.change('00000000-0000-4000-8000-0000000000ff', { active: false })).toBeNull()
  })
})

describe('checking a promo code before the checkout', () => {
  const price = { period: PLAN_PERIOD.Month, amountCents: 300 }

  it('tells what the code does to the price, and holds no use', async () => {
    const { promos, make, promoStore } = setup()
    await make()
    const checked = await promos.check(ANN.id, ' spring ', price)
    expect(checked).toEqual({
      ok: true,
      value: { kind: 'percent', value: 50, price: { priceCents: 300, payCents: 150, payments: 1, cut: false } }
    })
    expect(promoStore.uses.size).toBe(0)
  })

  it("tells a code that is cut at the gateway's lowest price", async () => {
    const { promos, make } = setup()
    await make({ code: 'FREE', kind: PROMO_KIND.Months, value: 1 })
    const checked = await promos.check(ANN.id, 'free', price)
    expect(checked).toMatchObject({ ok: true, value: { price: { payCents: 100, cut: true } } })
  })

  it('refuses an unknown, switched off, expired and used up code alike', async () => {
    const { promos, make, later, open, buy } = setup()
    await open()
    expect(await promos.check(ANN.id, 'NOPE', price)).toEqual({ ok: false, error: PROMO_REFUSAL.Invalid })
    expect(await promos.check(ANN.id, '!!', price)).toEqual({ ok: false, error: PROMO_REFUSAL.Invalid })

    const off = await make({ code: 'OFF' })
    await promos.change(off.id, { active: false })
    expect(await promos.check(ANN.id, 'OFF', price)).toEqual({ ok: false, error: PROMO_REFUSAL.Invalid })

    await make({ code: 'SHORT', expiresAt: new Date(START.getTime() + HOUR_MS).toISOString() })
    expect((await promos.check(ANN.id, 'SHORT', price)).ok).toBe(true)
    later(HOUR_MS)
    expect(await promos.check(ANN.id, 'SHORT', price)).toEqual({ ok: false, error: PROMO_REFUSAL.Invalid })

    await make({ code: 'ONCE', maxUses: 1 })
    expect((await buy(BOB, 'ONCE')).ok).toBe(true)
    expect(await promos.check(CAT.id, 'ONCE', price)).toEqual({ ok: false, error: PROMO_REFUSAL.Invalid })
  })

  it('tells a user who used a code that they did, and lets another user use it', async () => {
    const { promos, make, open, buy } = setup()
    await open()
    await make()
    expect((await buy(ANN, 'SPRING')).ok).toBe(true)
    expect(await promos.check(ANN.id, 'SPRING', price)).toEqual({ ok: false, error: PROMO_REFUSAL.Used })
    expect((await promos.check(BOB.id, 'SPRING', price)).ok).toBe(true)
  })

  it('stops looking at codes of a user who guessed wrong too often, until the window has passed', async () => {
    const { promos, make, later } = setup()
    await make()
    for (let each = 0; each < MOST_MISSES_PER_USER; each += 1) {
      expect(await promos.check(ANN.id, `WRONG${String(each)}`, price)).toEqual({
        ok: false,
        error: PROMO_REFUSAL.Invalid
      })
    }
    // Even the right code is not looked at now
    expect(await promos.check(ANN.id, 'SPRING', price)).toEqual({ ok: false, error: PROMO_REFUSAL.TooManyGuesses })
    // Another user is not held back by it
    expect((await promos.check(BOB.id, 'SPRING', price)).ok).toBe(true)
    later(MISS_WINDOW_MS)
    expect((await promos.check(ANN.id, 'SPRING', price)).ok).toBe(true)
  })
})

describe('a checkout with a promo code', () => {
  it("asks the gateway for exactly the discount the buyer was told, and counts the code's use only when the payment is confirmed", async () => {
    const { store, fake, make, open, buy, promos } = setup()
    await open()
    await make({ kind: PROMO_KIND.Amount, value: 100, span: PROMO_SPAN.Payments, payments: 3 })
    const started = await buy(ANN, ' spring ', false)
    if (!started.ok) throw new Error(started.error)
    expect(fake.discounts.get(started.checkoutId)).toMatchObject({ offCents: 100, payments: 3 })
    // Held by the checkout, and not used yet
    expect((await promos.list()).codes[0]).toMatchObject({ uses: 0, reserved: 1 })
    expect(store.promoConfirmed.size).toBe(0)
  })

  it('counts a use once a payment is confirmed, with the mode of the payment, and a second delivery of it changes nothing', async () => {
    const { subscriptions, store, fake, make, open, promos } = setup()
    await open()
    await make()
    const started = await subscriptions.startCheckout(ANN, { planId: 'plus', period: PLAN_PERIOD.Month }, 'SPRING')
    expect(started.ok).toBe(true)
    const checkoutId = fake.checkoutIds().at(-1) ?? ''
    const delivery = fake.pay(checkoutId)
    const key = await subscriptions.receive(delivery.body, delivery.headers)
    await subscriptions.handle(key)
    await subscriptions.handle(key)
    expect((await promos.list()).codes[0]).toMatchObject({ uses: 1, reserved: 0 })
    expect([...store.promoConfirmed.values()]).toMatchObject([{ mode: PAYMENT_MODE.Live }])
  })

  it('takes no use for a checkout at the price shown, nor for one the gateway refused, and gives back what a refused one held', async () => {
    const { fake, make, open, buy, promos, promoStore } = setup()
    await open()
    await make({ maxUses: 1 })
    expect((await buy(ANN, undefined, false)).ok).toBe(true)
    expect(promoStore.uses.size).toBe(0)

    fake.refuseWith('the gateway is down')
    expect(await buy(BOB, 'SPRING', false)).toEqual({ ok: false, error: BILLING_REFUSAL.GatewayRefused })
    fake.refuseWith(null)
    expect(promoStore.uses.size).toBe(0)
    expect((await promos.list()).codes[0]).toMatchObject({ uses: 0, reserved: 0 })
    // The one use is still there for the next checkout
    expect((await buy(CAT, 'SPRING', false)).ok).toBe(true)
  })

  it('never gives two checkouts at once the last use of a code', async () => {
    const { subscriptions, make, open, promos } = setup()
    await open()
    await make({ maxUses: 1 })
    const [first, second, third] = await Promise.all(
      [ANN, BOB, CAT].map((user) =>
        subscriptions.startCheckout(user, { planId: 'plus', period: PLAN_PERIOD.Month }, 'SPRING')
      )
    )
    expect([first, second, third].filter((result) => result?.ok)).toHaveLength(1)
    expect([first, second, third].filter((result) => !result?.ok)).toEqual([
      { ok: false, error: BILLING_REFUSAL.PromoInvalid },
      { ok: false, error: BILLING_REFUSAL.PromoInvalid }
    ])
    expect((await promos.list()).codes[0]).toMatchObject({ uses: 0, reserved: 1, state: PROMO_STATE.Active })
  })

  it('does not use a code up by a checkout that was left: its hold ends by time', async () => {
    const { later, make, open, buy } = setup()
    await open()
    await make({ maxUses: 1 })
    expect((await buy(ANN, 'SPRING', false)).ok).toBe(true)
    // Held while the checkout may still be paid
    expect(await buy(BOB, 'SPRING', false)).toEqual({ ok: false, error: BILLING_REFUSAL.PromoInvalid })
    later(PROMO_RESERVATION_MS + PROMO_HOLD_GRACE_MS)
    expect((await buy(BOB, 'SPRING', false)).ok).toBe(true)
  })

  it('lets a user who left a checkout make another with the same code', async () => {
    const { make, open, buy } = setup()
    await open()
    await make({ maxUses: 1 })
    expect((await buy(ANN, 'SPRING', false)).ok).toBe(true)
    expect((await buy(ANN, 'SPRING', false)).ok).toBe(true)
  })

  it("ends the gateway's discount with the code", async () => {
    const { fake, make, open, buy } = setup()
    await open()
    const endsAt = new Date(START.getTime() + 10 * 60 * 1000)
    await make({ expiresAt: endsAt.toISOString() })
    const started = await buy(ANN, 'SPRING', false)
    if (!started.ok) throw new Error(started.error)
    expect(fake.discounts.get(started.checkoutId)?.expiresAt).toEqual(endsAt)
  })

  it('cuts a code that would take a payment below the lowest price the gateway takes, and asks for no more than that', async () => {
    const { fake, make, open, buy } = setup()
    await open()
    await make({ code: 'FREEMONTH', kind: PROMO_KIND.Months, value: 2 })
    const started = await buy(ANN, 'FREEMONTH', false)
    if (!started.ok) throw new Error(started.error)
    // A month of Plus is $3.00: two free months are cut to $1.00 a payment
    expect(fake.discounts.get(started.checkoutId)).toMatchObject({ offCents: 200, payments: 2 })
  })

  it('takes no code where none is wired', async () => {
    const { buy, open } = setup({ withPromos: false })
    await open()
    expect(await buy(ANN, 'SPRING', false)).toEqual({ ok: false, error: BILLING_REFUSAL.PromoInvalid })
  })

  it('refuses a code that its user used once their subscription is over, and says so', async () => {
    const { subscriptions, fake, make, open, buy } = setup()
    await open()
    await make()
    const bought = await buy(ANN, 'SPRING')
    if (!bought.ok) throw new Error(bought.error)
    const subscriptionId = fake.subscriptionOfCheckout(bought.checkoutId)?.subscriptionId ?? ''
    const ended = fake.happen(subscriptionId, 'ended')
    await subscriptions.handle(await subscriptions.receive(ended.body, ended.headers))
    expect(await buy(ANN, 'SPRING', false)).toEqual({ ok: false, error: BILLING_REFUSAL.PromoUsed })
    // At the price shown the same user may buy again
    expect((await buy(ANN, undefined, false)).ok).toBe(true)
  })
})

describe('the limits and the edges of the promo codes (review of 17.5)', () => {
  const price = { period: PLAN_PERIOD.Month, amountCents: 300 }

  it('counts wrong codes sent together as many tries as there are, and takes one back when a code is right', async () => {
    const { promos, make } = setup()
    await make()
    const wrong = await Promise.all(
      Array.from({ length: 20 }, (_, each) => promos.check(ANN.id, `WRONG${String(each)}`, price))
    )
    expect(wrong.filter((answer) => !answer.ok && answer.error === PROMO_REFUSAL.Invalid)).toHaveLength(
      MOST_MISSES_PER_USER
    )
    expect(wrong.filter((answer) => !answer.ok && answer.error === PROMO_REFUSAL.TooManyGuesses)).toHaveLength(
      20 - MOST_MISSES_PER_USER
    )
    // A user who is right is not counted: thirty checks of a good code, one after another, are all answered
    for (let each = 0; each < 30; each += 1) expect((await promos.check(BOB.id, 'SPRING', price)).ok).toBe(true)
  })

  it('takes a code as no code for a price it takes nothing off, at the lowest the gateway takes', async () => {
    const { promos, make, open, buy } = setup({ lowest: 300 })
    await open()
    await make()
    expect(await promos.check(ANN.id, 'SPRING', price)).toEqual({ ok: false, error: PROMO_REFUSAL.Invalid })
    expect(await buy(ANN, 'SPRING', false)).toEqual({ ok: false, error: BILLING_REFUSAL.PromoInvalid })
    expect((await promos.list()).codes[0]).toMatchObject({ reserved: 0 })
  })

  it('holds a use a little after the gateway’s discount ends, so that a late confirmation still finds it', async () => {
    const { fake, promoStore, make, open, buy, later } = setup()
    await open()
    await make({ maxUses: 1 })
    const started = await buy(ANN, 'SPRING', false)
    if (!started.ok) throw new Error(started.error)
    const endsAt = fake.discounts.get(started.checkoutId)?.expiresAt.getTime() ?? 0
    expect(promoStore.uses.get(started.checkoutId)?.reservedUntil.getTime()).toBe(endsAt + PROMO_HOLD_GRACE_MS)
    later(PROMO_RESERVATION_MS + 1000)
    // The discount has ended at the gateway, and the use is still held
    expect(await buy(BOB, 'SPRING', false)).toEqual({ ok: false, error: BILLING_REFUSAL.PromoInvalid })
  })
})

describe('the limit on guessing promo codes, by itself (review of 17.5)', () => {
  it('counts the tries of each user alone, forgets them with the window, and takes back nothing from a user who has none', () => {
    const limit = new PromoGuessLimit()
    limit.forgive('nobody', 0)
    for (let each = 0; each < MOST_MISSES_PER_USER; each += 1) limit.miss('ann', each)
    expect(limit.allows('ann', 10)).toBe(false)
    expect(limit.allows('bob', 10)).toBe(true)
    limit.forgive('ann', 10)
    expect(limit.allows('ann', 10)).toBe(true)
    limit.miss('ann', 11)
    expect(limit.allows('ann', 11 + MISS_WINDOW_MS)).toBe(true)
  })

  it('stops all users together after the most wrong codes, and keeps its memory bounded', () => {
    const limit = new PromoGuessLimit()
    for (let each = 0; each < MOST_MISSES_IN_ALL; each += 1) limit.miss(`user-${String(each)}`, each)
    expect(limit.allows('someone-new', 1000)).toBe(false)
    expect(limit.allows('someone-new', 1000 + MISS_WINDOW_MS)).toBe(true)
    const many = new PromoGuessLimit()
    for (let each = 0; each < 10_050; each += 1) many.miss(`user-${String(each)}`, each * MISS_WINDOW_MS)
    expect(many.allows('user-0', 10_050 * MISS_WINDOW_MS)).toBe(true)
  })
})

describe('what an admin makes and a code that goes away (review of 17.5)', () => {
  it('keeps the end of a code that was made with one, and lists it as it is', async () => {
    const { promos, make } = setup()
    const made = await make({ expiresAt: '2027-03-01T10:00:00.000Z', maxUses: 2, note: 'kept' })
    expect(made).toMatchObject({ expiresAt: '2027-03-01T10:00:00.000Z', maxUses: 2, note: 'kept' })
    expect((await promos.change(made.id, { expiresAt: null, maxUses: null }))?.expiresAt).toBeNull()
  })

  it('refuses a code that was taken away between its lookup and its hold', async () => {
    const { promos, promoStore, make } = setup()
    const { id } = await make()
    const lookup = promoStore.byCode.bind(promoStore)
    promoStore.byCode = async (name) => {
      const found = await lookup(name)
      promoStore.codes.delete(id)
      return found
    }
    expect(await promos.check(ANN.id, 'SPRING', { period: PLAN_PERIOD.Month, amountCents: 300 })).toEqual({
      ok: false,
      error: PROMO_REFUSAL.Invalid
    })
  })
})

describe('a plan change while a promo discount lasts', () => {
  async function discounted(span: CreatePromoCode['span'], payments: number | null): Promise<Setup> {
    const set = setup()
    await set.open()
    await set.make({ span, payments })
    const bought = await set.buy(ANN, 'SPRING')
    if (!bought.ok) throw new Error(bought.error)
    return set
  }

  it('is refused while the discount lasts, where the gateway is not known to change such a subscription, and cancelling still works', async () => {
    const { subscriptions } = await discounted(PROMO_SPAN.Forever, null)
    const bigger = await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })
    expect(bigger).toEqual({ ok: false, error: BILLING_REFUSAL.DiscountActive })
    const smaller = await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Year })
    expect(smaller.ok).toBe(false)
    // Taking back a change with the current plan, and a cancellation, are not refused
    expect((await subscriptions.change(ANN.id, { planId: 'plus', period: PLAN_PERIOD.Month })).ok).toBe(true)
    expect((await subscriptions.cancel(ANN.id)).ok).toBe(true)
  })

  it('is allowed once the discount has ended', async () => {
    const { subscriptions, later } = await discounted(PROMO_SPAN.First, null)
    expect(await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: BILLING_REFUSAL.DiscountActive
    })
    later(32 * DAY_MS)
    expect((await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })).ok).toBe(true)
  })

  it('is allowed where the gateway is proved to change a discounted subscription', async () => {
    const { subscriptions, fake } = await discounted(PROMO_SPAN.Forever, null)
    fake.changesWhileDiscounted = true
    expect((await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })).ok).toBe(true)
  })

  it('is never refused for a subscription that used no code', async () => {
    const { subscriptions, buy, open } = setup()
    await open()
    expect((await buy(ANN, undefined)).ok).toBe(true)
    expect((await subscriptions.change(ANN.id, { planId: 'pro', period: PLAN_PERIOD.Month })).ok).toBe(true)
  })
})
