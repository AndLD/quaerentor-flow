import { ConflictException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type CreatePromoCode,
  PLAN_PERIOD,
  PROMO_KIND,
  PROMO_SPAN
} from '@quaerentor/contracts'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import type { Sessions, User } from '../../src/accounts/index.js'
import type { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { PROMO_REFUSAL, PromoCodes, type PromoRefusal } from '../../src/billing/application/promo-codes.js'
import {
  BILLING_REFUSAL,
  type BillingRefusal,
  type Subscriptions
} from '../../src/billing/application/subscriptions.js'
import { BillingController } from '../../src/billing/interfaces/billing.controller.js'
import { AdminPromoCodesController } from '../../src/billing/interfaces/promo-admin.controller.js'
import { PromoController } from '../../src/billing/interfaces/promo.controller.js'
import { promoRefusal } from '../../src/billing/interfaces/promo-refusal.js'
import { MemoryPromos } from '../support/memory-promos.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com', access: 'active' } as User
const START = new Date('2027-01-10T12:00:00Z')
const PLUS_MONTH = { id: 'p', planId: 'plus', period: PLAN_PERIOD.Month, amountCents: 300, currency: 'USD' }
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
const promosOf = (): PromoCodes =>
  new PromoCodes(
    new MemoryPromos(),
    { now: () => START },
    (() => {
      let each = 0
      return () => `00000000-0000-4000-8000-${String(++each).padStart(12, '0')}`
    })(),
    100
  )
const catalogOf = (price: typeof PLUS_MONTH | null): PlanCatalog =>
  ({ currentPrice: () => Promise.resolve(price) }) as unknown as PlanCatalog

describe('the refusals of a promo code as the routes tell them (task 17.5)', () => {
  it.each([
    [PROMO_REFUSAL.Invalid, HttpStatus.NOT_FOUND, API_ERROR_CODE.PromoCodeInvalid],
    [PROMO_REFUSAL.Used, HttpStatus.CONFLICT, API_ERROR_CODE.PromoCodeUsed],
    [PROMO_REFUSAL.TooManyGuesses, HttpStatus.TOO_MANY_REQUESTS, API_ERROR_CODE.TooManyAttempts]
  ] as [PromoRefusal, number, string][])('tell %s as its status and code', (refusal, status, code) => {
    const error = promoRefusal(refusal)
    expect(error).toBeInstanceOf(HttpException)
    expect(error.getStatus()).toBe(status)
    expect(error.getResponse()).toMatchObject({ code })
  })

  it.each([
    [BILLING_REFUSAL.PromoInvalid, HttpStatus.NOT_FOUND, API_ERROR_CODE.PromoCodeInvalid],
    [BILLING_REFUSAL.PromoUsed, HttpStatus.CONFLICT, API_ERROR_CODE.PromoCodeUsed],
    [BILLING_REFUSAL.PromoGuesses, HttpStatus.TOO_MANY_REQUESTS, API_ERROR_CODE.TooManyAttempts],
    [BILLING_REFUSAL.DiscountActive, HttpStatus.CONFLICT, API_ERROR_CODE.DiscountActive]
  ] as [BillingRefusal, number, string][])(
    'of the checkout and the change, %s, are told alike',
    async (refusal, status, code) => {
      const refused = Promise.resolve({ ok: false as const, error: refusal })
      const controller = new BillingController(
        { startCheckout: () => refused, change: () => refused } as unknown as Subscriptions,
        Object.create(null) as Sessions
      )

      for (const call of [
        controller.checkout(ANN, { planId: 'plus', period: 'month', promoCode: 'spring' }),
        controller.change(ANN, { planId: 'plus', period: 'month' })
      ]) {
        const error = (await Promise.resolve(call).catch((thrown: unknown) => thrown)) as HttpException
        expect(error.getStatus()).toBe(status)
        expect(error.getResponse()).toMatchObject({ code })
      }
    }
  )

  it('hands the code of the checkout on, apart from the plan', async () => {
    const asked: unknown[][] = []
    const controller = new BillingController(
      {
        startCheckout: (...args: unknown[]) => {
          asked.push(args)
          return Promise.resolve({ ok: true, value: { url: 'https://pay.test/1' } })
        }
      } as unknown as Subscriptions,
      Object.create(null) as Sessions
    )

    await controller.checkout(ANN, { planId: 'plus', period: 'month', promoCode: 'spring' })
    await controller.checkout(ANN, { planId: 'plus', period: 'year' })

    expect(asked).toEqual([
      [{ id: ANN.id, email: ANN.email }, { planId: 'plus', period: 'month' }, 'spring'],
      [{ id: ANN.id, email: ANN.email }, { planId: 'plus', period: 'year' }, undefined]
    ])
  })
})

describe('the route that checks a promo code (task 17.5)', () => {
  it('tells what a code does to the price of the plan asked, and refuses a plan with no price, and a code that does not work', async () => {
    const promos = promosOf()
    await promos.create(codeOf(), ANN.id)

    const controller = new PromoController(promos, catalogOf(PLUS_MONTH))
    expect(await controller.check(ANN, { planId: 'plus', period: 'month', code: 'spring' })).toMatchObject({
      kind: 'percent',
      price: { priceCents: 300, payCents: 150, payments: 1, cut: false }
    })
    const unknown = await Promise.resolve(
      controller.check(ANN, { planId: 'plus', period: 'month', code: 'nope' })
    ).catch((thrown: unknown) => thrown as HttpException)
    expect((unknown as HttpException).getResponse()).toMatchObject({ code: API_ERROR_CODE.PromoCodeInvalid })
    await expect(
      new PromoController(promos, catalogOf(null)).check(ANN, {
        planId: 'gold',
        period: 'month',
        code: 'spring'
      })
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})

describe('the admin routes of the promo codes (task 17.5)', () => {
  it('list, make, refuse a name that exists with a code of its own, and change a code or find none', async () => {
    const controller = new AdminPromoCodesController(promosOf())

    expect((await controller.list()).codes).toEqual([])
    const made = await controller.create(codeOf(), ANN)
    expect(made.code).toMatchObject({ code: 'SPRING', state: 'active' })
    const twice = await Promise.resolve(controller.create(codeOf(), ANN)).catch(
      (thrown: unknown) => thrown as ConflictException
    )
    expect(twice).toBeInstanceOf(ConflictException)
    expect((twice as ConflictException).getResponse()).toMatchObject({ code: API_ERROR_CODE.PromoCodeExists })
    expect((await controller.change(made.code.id, { active: false })).code).toMatchObject({ state: 'disabled' })
    await expect(controller.change('00000000-0000-4000-8000-0000000000ff', { active: false })).rejects.toBeInstanceOf(
      NotFoundException
    )
  })

  it('are audited with the rule of the code and the change, and never a user', () => {
    const made = auditedOf(Reflect.get(AdminPromoCodesController.prototype, 'create'))
    expect(made?.action).toBe(AUDIT_ACTION.PromoCodeCreate)
    expect(made?.of({ params: {}, body: codeOf(), answer: undefined, note: {} })).toEqual({
      type: AUDIT_TARGET.PromoCode,
      id: null,
      change: codeOf()
    })
    const changed = auditedOf(Reflect.get(AdminPromoCodesController.prototype, 'change'))
    expect(changed?.action).toBe(AUDIT_ACTION.PromoCodeChange)
    expect(
      changed?.of({ params: { promoCodeId: 'id-1' }, body: { active: false }, answer: undefined, note: {} })
    ).toEqual({ type: AUDIT_TARGET.PromoCode, id: 'id-1', change: { active: false } })
    expect(changed?.of({ params: {}, body: { active: true }, answer: undefined, note: {} })).toMatchObject({ id: null })
  })
})
