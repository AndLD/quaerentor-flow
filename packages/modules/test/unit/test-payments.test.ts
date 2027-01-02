import { randomUUID } from 'node:crypto'
import { ForbiddenException, NotFoundException } from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type Limits,
  PAYMENT_MODE,
  PLAN_PERIOD,
  type PlanPeriod,
  TEST_EVENT,
  TEST_OFFER,
  TRIAL_STATE,
  UNLIMITED
} from '@quaerentor/contracts'
import type { Notifier } from '@quaerentor/kernel'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import type { StoredPrice } from '../../src/billing/application/plan-catalog.js'
import { Subscriptions } from '../../src/billing/application/subscriptions.js'
import { HIDDEN, hidePersonal, lowerLimits, TestPayments } from '../../src/billing/application/test-payments.js'
import { Trials } from '../../src/billing/application/trials.js'
import { FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import {
  NotFoundWithoutPermission,
  TestPaymentsController
} from '../../src/billing/interfaces/test-payments.controller.js'
import { PLANS } from '../../src/plans/index.js'
import { MemoryBilling } from '../support/memory-billing.js'
import { MemoryCatalog } from '../support/memory-catalog.js'
import { MemoryTrials } from '../support/memory-trials.js'

// The page of test payments (task 17.15) over the stores in memory: what it shows, what it hides, and the one press that ends a test.

/** An admin whose billing.test was taken away. */
const LOST = '00000000-0000-4000-8000-0000000000ee'
/** Who holds a test, as the store would tell. */
const holders = new Set<string>()

const ADA = { id: '00000000-0000-4000-8000-0000000000ad', email: 'ada@example.com' }
const NOW = new Date('2027-01-19T12:00:00Z')

interface Setup {
  readonly payments: TestPayments
  readonly fake: FakePaymentGateway
  readonly billing: MemoryBilling
  readonly trialStore: MemoryTrials
  readonly pay: () => Promise<void>
  readonly planOf: (userId: string) => string
}

function setup(options: { store?: boolean } = {}): Setup {
  const clock = { now: () => NOW }
  const billing = new MemoryBilling()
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
  const fake = new FakePaymentGateway(clock, 'test-secret', PAYMENT_MODE.Test, undefined, 'fake-test')
  for (const price of catalog.prices) fake.sell(price, price.amountCents)
  const subscriptions = new Subscriptions(
    billing,
    fake,
    prices,
    { isOpenFor: () => Promise.resolve(true) },
    { mode: PAYMENT_MODE.Test, returnUrl: 'https://quaerentor.test/admin/test-payments?checkout=done' },
    clock,
    randomUUID,
    { warn: () => undefined }
  )
  const trialStore = new MemoryTrials()
  const trials = new Trials(
    trialStore,
    { isOpenFor: () => Promise.resolve(false) },
    { tell: () => Promise.resolve() } as unknown as Notifier,
    () => Promise.resolve(),
    clock,
    randomUUID
  )
  const planOf = (userId: string): string => billing.plans.get(userId) ?? trialStore.plans.get(userId) ?? 'free'
  const payments = new TestPayments(
    subscriptions,
    billing,
    trials,
    {
      // Ada holds nothing but her tests here
      plansOf: (userId) => Promise.resolve({ plan: planOf(userId), planWithoutTests: 'free' }),
      limitsOfPlan: (planId) => Promise.resolve(PLANS[planId === 'pro' ? 'pro' : planId === 'plus' ? 'plus' : 'free']),
      listPublic: () =>
        Promise.resolve({
          plans: ['free', 'plus', 'pro'].map((id) => {
            const month = catalog.prices.find((price) => price.planId === id && price.period === PLAN_PERIOD.Month)
            const year = catalog.prices.find((price) => price.planId === id && price.period === PLAN_PERIOD.Year)
            const shown = (price: StoredPrice | undefined): { amountCents: number; currency: 'USD' } | null =>
              price === undefined ? null : { amountCents: price.amountCents, currency: 'USD' as const }
            return { id, name: id, limits: PLANS.free, prices: { month: shown(month), year: shown(year) } }
          })
        })
    },
    options.store ?? true,
    { holding: () => Promise.resolve([...holders]), mayTest: (userId) => Promise.resolve(userId !== LOST) }
  )
  /** Ada pays the newest checkout at the fake test store. */
  const pay = async (): Promise<void> => {
    const delivery = fake.pay(fake.checkoutIds().at(-1) ?? '')
    await subscriptions.handle(await subscriptions.receive(delivery.body, delivery.headers))
  }
  return { payments, fake, billing, trialStore, pay, planOf }
}

describe('the page of test payments (task 17.15)', () => {
  it('offers each plan of the website for each period it has a price of, then the daily products, with the limits they hold back', async () => {
    const { payments } = setup()

    const view = await payments.view(ADA.id)

    expect(view).toMatchObject({ store: true, plan: 'free', planAfterTest: 'free', lowerAfterTest: [] })
    expect(view.offers.map(({ planId, period, offer, amountCents }) => [planId, period, offer, amountCents])).toEqual([
      ['plus', PLAN_PERIOD.Month, null, 300],
      ['plus', PLAN_PERIOD.Year, null, 1800],
      ['pro', PLAN_PERIOD.Month, null, 700],
      ['pro', PLAN_PERIOD.Year, null, 4200],
      ['plus', PLAN_PERIOD.Month, TEST_OFFER.Daily, 100],
      ['pro', PLAN_PERIOD.Month, TEST_OFFER.Daily, 200],
      ['pro', PLAN_PERIOD.Month, TEST_OFFER.DailyAfterTrial, 100]
    ])
    expect(view.offers.find(({ offer }) => offer === TEST_OFFER.DailyAfterTrial)?.trialDays).toBe(1)
    expect(view.subscription).toBeNull()
    expect(view.events).toEqual([])
  })

  it('buys a daily test plan, shows its events with the email hidden, and tells the limits lower once the test ends', async () => {
    const { payments, pay, planOf } = setup()

    expect(
      (await payments.checkout(ADA, { planId: 'pro', period: PLAN_PERIOD.Month, offer: TEST_OFFER.Daily })).ok
    ).toBe(true)
    await pay()
    const view = await payments.view(ADA.id)

    expect(planOf(ADA.id)).toBe('pro')
    expect(view.subscription).toMatchObject({ planId: 'pro', mode: PAYMENT_MODE.Test, testOffer: TEST_OFFER.Daily })
    expect(view.lowerAfterTest).toContain('bots')
    expect(view.events).toHaveLength(1)
    expect(view.events[0]).toMatchObject({ kind: 'paid', outcome: 'applied', madeHere: false })
  })

  it('changes, fails, cancels and ends a test plan at one press, and the account is back on what it held', async () => {
    const { payments, pay, planOf } = setup()
    await payments.checkout(ADA, { planId: 'plus', period: PLAN_PERIOD.Month, offer: null })
    await pay()

    const changed = await payments.change(ADA.id, { planId: 'pro', period: PLAN_PERIOD.Month })
    expect(changed.ok && changed.value.subscription?.planId).toBe('pro')
    const failed = await payments.sendEvent(ADA.id, TEST_EVENT.Failed)
    expect(failed.ok && failed.value.subscription?.state).toBe('pastDue')
    expect(failed.ok && failed.value.events[0]?.madeHere).toBe(true)
    expect((await payments.sendEvent(ADA.id, TEST_EVENT.Renewal)).ok).toBe(true)
    const ending = await payments.cancel(ADA.id)
    expect(ending.ok && ending.value.subscription?.state).toBe('ending')

    const ended = await payments.end(ADA.id)

    expect(ended.subscription).toBeNull()
    expect(planOf(ADA.id)).toBe('free')
    expect(await payments.sendEvent(ADA.id, TEST_EVENT.Refund)).toEqual({ ok: false, error: 'not-found' })
    expect(await payments.change(ADA.id, { planId: 'plus', period: PLAN_PERIOD.Month })).toEqual({
      ok: false,
      error: 'not-found'
    })
  })

  it('begins a test trial whatever the switch says, shows its end, and ends it with the test', async () => {
    const { payments, trialStore } = setup()

    const started = await payments.startTrial(ADA.id)

    expect(started.ok && started.value.state).toBe(TRIAL_STATE.Running)
    expect((await payments.view(ADA.id)).trialEndsAt).not.toBeNull()
    expect(trialStore.plans.get(ADA.id)).toBe('pro')
    await payments.end(ADA.id)
    expect((await payments.view(ADA.id)).trialEndsAt).toBeNull()
    expect(trialStore.plans.get(ADA.id)).toBe('free')
  })

  it('ends the tests of an admin who may test no more, and leaves the others’', async () => {
    const { payments, pay, planOf } = setup()
    await payments.checkout(
      { id: LOST, email: 'lost@example.com' },
      { planId: 'pro', period: PLAN_PERIOD.Month, offer: null }
    )
    await pay()
    await payments.checkout(ADA, { planId: 'pro', period: PLAN_PERIOD.Month, offer: null })
    await pay()
    holders.add(LOST).add(ADA.id)

    expect(await payments.endWithoutPermission()).toBe(1)

    expect(planOf(LOST)).toBe('free')
    expect(planOf(ADA.id)).toBe('pro')
    holders.clear()
  })

  it('tells the test store of an end of the tries made here, so that it renews nothing after it', async () => {
    const { payments, pay, fake } = setup()
    await payments.checkout(ADA, { planId: 'plus', period: PLAN_PERIOD.Month, offer: null })
    await pay()

    await payments.sendEvent(ADA.id, TEST_EVENT.TriesEnded)

    expect(fake.calls).toContain('cancel now')
  })

  it('says when no test store is set, and takes only the test store', () => {
    expect((): unknown =>
      Reflect.construct(TestPayments, [{ mode: PAYMENT_MODE.Live }, new MemoryBilling(), {}, {}, true])
    ).toThrow('test store alone')
  })
})

describe('what the page hides of an event (task 17.15)', () => {
  it('hides every email, the person’s name, address, phone and card, and any secret, and keeps the rest', () => {
    const body = {
      id: 'evt_1',
      eventType: 'checkout.completed',
      object: {
        product: { object: 'product', name: 'Quaerentor Plus', price: 300 },
        customer: { object: 'customer', id: 'cust_1', email: 'ada@example.com', name: 'Ada L', country: 'UA' },
        billing_address: { line1: 'Main 1', city: 'Kyiv' },
        note: 'paid by ada@example.com for sure',
        first_name: 'Ada',
        phone_number: '+380',
        vat_id: 'UA1',
        custom_fields: [{ text: { value: 'Ada Lovelace' } }],
        last_four: '4242',
        api_key: 'creem_test_x',
        items: [{ phone: '+380', ok: true }],
        amount: 300
      }
    }

    expect(hidePersonal(body)).toEqual({
      id: 'evt_1',
      eventType: 'checkout.completed',
      object: {
        product: { object: 'product', name: 'Quaerentor Plus', price: 300 },
        customer: { object: 'customer', id: 'cust_1', email: HIDDEN, name: HIDDEN, country: 'UA' },
        billing_address: HIDDEN,
        note: `paid by ${HIDDEN} for sure`,
        first_name: HIDDEN,
        phone_number: HIDDEN,
        vat_id: HIDDEN,
        custom_fields: HIDDEN,
        last_four: HIDDEN,
        api_key: HIDDEN,
        items: [{ phone: HIDDEN, ok: true }],
        amount: 300
      }
    })
    expect(hidePersonal(null)).toBeNull()
  })

  it('names the limits of a plan lower than another’s, the unlimited one the highest', () => {
    const now: Limits = { ...PLANS.pro, bots: UNLIMITED }

    expect(lowerLimits(now, { ...now, bots: 100 })).toEqual(['bots'])
    expect(lowerLimits(now, now)).toEqual([])
  })
})

describe('the routes of the page of test payments (task 17.15)', () => {
  it('answers not found to anyone without billing.test, and every other refusal as it is', () => {
    const replies: { status: number; body: unknown }[] = []
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({
          status: (status: number) => ({ json: (body: unknown) => replies.push({ status, body }) })
        })
      })
    } as never
    const filter = new NotFoundWithoutPermission()

    filter.catch(new ForbiddenException({ code: API_ERROR_CODE.PermissionMissing, message: 'no' }), host)
    filter.catch(new ForbiddenException({ code: API_ERROR_CODE.SecondFactorRequired, message: 'challenge' }), host)
    filter.catch(new ForbiddenException('plain'), host)

    expect(replies).toEqual([
      { status: 404, body: { code: API_ERROR_CODE.NotFound, message: 'Not found' } },
      { status: 403, body: { code: API_ERROR_CODE.SecondFactorRequired, message: 'challenge' } },
      { status: 403, body: { code: API_ERROR_CODE.RequestRefused, message: 'plain' } }
    ])
  })

  it('writes each action of the admin in the audit log, with what was asked and no target but their own test payments', () => {
    const audited = (name: string, body: unknown): unknown =>
      auditedOf(Reflect.get(TestPaymentsController.prototype, name) as object)?.of({
        params: {},
        body,
        answer: undefined,
        note: {}
      })
    const actionOf = (name: string): string | undefined =>
      auditedOf(Reflect.get(TestPaymentsController.prototype, name) as object)?.action

    expect(['checkout', 'change', 'cancel', 'end', 'sendEvent', 'startTrial', 'customerPage'].map(actionOf)).toEqual([
      AUDIT_ACTION.TestCheckout,
      AUDIT_ACTION.TestChange,
      AUDIT_ACTION.TestCancel,
      AUDIT_ACTION.TestEnd,
      AUDIT_ACTION.TestEvent,
      AUDIT_ACTION.TestTrial,
      AUDIT_ACTION.TestCustomerPage
    ])
    expect(audited('checkout', { planId: 'pro', period: 'month', offer: 'daily' })).toEqual({
      type: AUDIT_TARGET.TestPayments,
      id: null,
      change: { planId: 'pro', period: 'month', offer: 'daily' }
    })
    expect(audited('end', {})).toEqual({ type: AUDIT_TARGET.TestPayments, id: null })
    expect(audited('change', { planId: 'plus', period: 'year' })).toMatchObject({
      change: { planId: 'plus', period: 'year' }
    })
    expect(audited('sendEvent', { kind: TEST_EVENT.Refund })).toMatchObject({ change: { kind: TEST_EVENT.Refund } })
  })

  it('hands each call to the page, and refuses as the routes of a user do', async () => {
    const { payments, pay } = setup()
    const controller = new TestPaymentsController(payments)
    const admin = { ...ADA } as never

    expect((await controller.read(admin)).store).toBe(true)
    expect((await controller.checkout(admin, { planId: 'plus', period: PLAN_PERIOD.Month, offer: null })).url).toMatch(
      /^https:/
    )
    await pay()
    expect((await controller.customerPage(admin)).url).toMatch(/^https:/)
    expect((await controller.change(admin, { planId: 'pro', period: PLAN_PERIOD.Month })).subscription?.planId).toBe(
      'pro'
    )
    expect((await controller.sendEvent(admin, { kind: TEST_EVENT.Renewal })).subscription?.state).toBe('active')
    expect((await controller.cancel(admin)).subscription?.state).toBe('ending')
    expect((await controller.end(admin)).subscription).toBeNull()
    await expect(controller.cancel(admin)).rejects.toBeInstanceOf(NotFoundException)
    expect((await controller.startTrial(admin)).trialEndsAt).not.toBeNull()
    await expect(controller.startTrial(admin)).rejects.toMatchObject({ status: 409 })
  })
})
