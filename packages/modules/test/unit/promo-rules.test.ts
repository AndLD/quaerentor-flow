import { PLAN_PERIOD, PROMO_KIND, PROMO_SPAN, PROMO_STATE } from '@quaerentor/contracts'
import {
  discountEnd,
  discountOf,
  normalizeCode,
  paymentsOf,
  type PromoRule,
  stateOf
} from '../../src/billing/application/promo-rules.js'

const percent = (
  value: number,
  span: PromoRule['span'] = PROMO_SPAN.First,
  payments: number | null = null
): PromoRule => ({
  kind: PROMO_KIND.Percent,
  value,
  span,
  payments
})
const amount = (value: number): PromoRule => ({
  kind: PROMO_KIND.Amount,
  value,
  span: PROMO_SPAN.First,
  payments: null
})
const months = (value: number): PromoRule => ({
  kind: PROMO_KIND.Months,
  value,
  span: PROMO_SPAN.First,
  payments: null
})

const NOW = new Date('2027-01-10T12:00:00Z')
const HOUR_MS = 60 * 60 * 1000

describe('the name of a promo code', () => {
  it('is kept in capitals and trimmed', () => {
    expect(normalizeCode('  spring-25 ')).toBe('SPRING-25')
  })

  it('is nothing for what cannot be a code, which is the same as a code that does not exist', () => {
    for (const text of ['', 'ab', 'a'.repeat(33), 'with space', '-leading', 'ünï', 'a;b', "a'b"]) {
      expect(normalizeCode(text)).toBeNull()
    }
  })
})

describe('the state of a promo code', () => {
  const code = { active: true, expiresAt: null, maxUses: null }

  it('is active while it works, has time and has uses left', () => {
    expect(stateOf(code, NOW, 0)).toBe(PROMO_STATE.Active)
    expect(stateOf({ ...code, maxUses: 3 }, NOW, 2)).toBe(PROMO_STATE.Active)
  })

  it('is disabled when an admin switched it off, before anything else', () => {
    const off = { active: false, expiresAt: new Date(NOW.getTime() - HOUR_MS), maxUses: 1 }
    expect(stateOf(off, NOW, 5)).toBe(PROMO_STATE.Disabled)
  })

  it('is expired at its end date, the moment itself included', () => {
    expect(stateOf({ ...code, expiresAt: new Date(NOW.getTime() + 1) }, NOW, 0)).toBe(PROMO_STATE.Active)
    expect(stateOf({ ...code, expiresAt: NOW }, NOW, 0)).toBe(PROMO_STATE.Expired)
  })

  it('is used up when its uses are taken', () => {
    expect(stateOf({ ...code, maxUses: 3 }, NOW, 3)).toBe(PROMO_STATE.UsedUp)
    expect(stateOf({ ...code, maxUses: 3 }, NOW, 4)).toBe(PROMO_STATE.UsedUp)
  })
})

describe('what a promo code does to a price', () => {
  it('takes a percent off', () => {
    expect(discountOf(percent(50), PLAN_PERIOD.Month, 700)).toMatchObject({ payCents: 350, offCents: 350, cut: false })
    expect(discountOf(percent(33), PLAN_PERIOD.Month, 300)).toMatchObject({ payCents: 201, offCents: 99 })
  })

  it('takes cents off, never more than the price', () => {
    expect(discountOf(amount(100), PLAN_PERIOD.Month, 700)).toMatchObject({ payCents: 600, offCents: 100, cut: false })
    expect(discountOf(amount(5000), PLAN_PERIOD.Month, 700)).toMatchObject({ payCents: 100, cut: true })
  })

  it("makes a month free, and says the payment is cut at the gateway's lowest price", () => {
    expect(discountOf(months(1), PLAN_PERIOD.Month, 700)).toEqual({
      priceCents: 700,
      payCents: 100,
      offCents: 600,
      payments: 1,
      cut: true
    })
  })

  it('takes a share of twelve months off the first year of a yearly plan', () => {
    expect(discountOf(months(3), PLAN_PERIOD.Year, 4200)).toMatchObject({
      payCents: 3150,
      offCents: 1050,
      payments: 1,
      cut: false
    })
    expect(discountOf(months(12), PLAN_PERIOD.Year, 4200)).toMatchObject({ payCents: 100, cut: true })
    expect(discountOf(months(24), PLAN_PERIOD.Year, 4200)).toMatchObject({ payCents: 100, cut: true })
  })

  it('never takes a payment below the lowest the gateway takes, whatever that is', () => {
    expect(discountOf(percent(100), PLAN_PERIOD.Month, 300)).toMatchObject({ payCents: 100, offCents: 200, cut: true })
    expect(discountOf(percent(100), PLAN_PERIOD.Month, 300, 0)).toMatchObject({
      payCents: 0,
      offCents: 300,
      cut: false
    })
    expect(discountOf(percent(99), PLAN_PERIOD.Month, 300, 200)).toMatchObject({ payCents: 200, cut: true })
  })

  it('leaves a payment at exactly the lowest price alone, and does not cut it', () => {
    expect(discountOf(amount(200), PLAN_PERIOD.Month, 300)).toMatchObject({ payCents: 100, offCents: 200, cut: false })
  })

  it('gives whole cents that add up to the price', () => {
    for (const value of [1, 7, 33, 66, 99]) {
      const discounted = discountOf(percent(value), PLAN_PERIOD.Year, 1801)
      expect(Number.isInteger(discounted.offCents)).toBe(true)
      expect(discounted.payCents + discounted.offCents).toBe(1801)
    }
  })
})

describe('for how many payments a promo code lasts', () => {
  it('is one for the first, the number given for a number of payments, and every one for forever', () => {
    expect(paymentsOf(percent(10), PLAN_PERIOD.Month)).toBe(1)
    expect(paymentsOf(percent(10, PROMO_SPAN.Payments, 3), PLAN_PERIOD.Month)).toBe(3)
    expect(paymentsOf(percent(10, PROMO_SPAN.Forever), PLAN_PERIOD.Year)).toBeNull()
  })

  it('is as many months for free months of a monthly plan, and one payment for a yearly plan', () => {
    expect(paymentsOf(months(3), PLAN_PERIOD.Month)).toBe(3)
    expect(paymentsOf(months(3), PLAN_PERIOD.Year)).toBe(1)
  })

  it('ends at the months of those payments from the first, and never for every payment', () => {
    const from = new Date('2027-01-10T12:00:00Z')
    expect(discountEnd(percent(10), PLAN_PERIOD.Month, from)?.toISOString()).toBe('2027-02-10T12:00:00.000Z')
    expect(discountEnd(percent(10, PROMO_SPAN.Payments, 3), PLAN_PERIOD.Month, from)?.toISOString()).toBe(
      '2027-04-10T12:00:00.000Z'
    )
    expect(discountEnd(percent(10), PLAN_PERIOD.Year, from)?.toISOString()).toBe('2028-01-10T12:00:00.000Z')
    expect(discountEnd(percent(10, PROMO_SPAN.Forever), PLAN_PERIOD.Month, from)).toBeNull()
  })
})
