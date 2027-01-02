import {
  changePromoCodeSchema,
  checkPromoCodeSchema,
  createPromoCodeSchema,
  LONGEST_PROMO_CODE,
  MOST_FREE_MONTHS,
  MOST_PROMO_PAYMENTS,
  PROMO_KIND,
  PROMO_SPAN,
  startCheckoutSchema
} from '../../src/index.js'
import { changeSubscriptionSchema } from '../../src/billing/subscriptions.js'

const code = (change: Record<string, unknown> = {}): Record<string, unknown> => ({
  code: 'spring',
  kind: PROMO_KIND.Percent,
  value: 50,
  span: PROMO_SPAN.First,
  payments: null,
  expiresAt: null,
  maxUses: null,
  ...change
})

describe('the promo codes an admin makes (task 17.5)', () => {
  it('keeps the name in capitals, trimmed, with an empty note by default', () => {
    expect(createPromoCodeSchema.parse(code({ code: '  spring-25_b ' }))).toMatchObject({
      code: 'SPRING-25_B',
      note: ''
    })
  })

  it.each([
    ['too short', { code: 'ab' }],
    ['too long', { code: 'a'.repeat(LONGEST_PROMO_CODE + 1) }],
    ['with a space', { code: 'two words' }],
    ['with a hyphen first', { code: '-spring' }],
    ['of other letters', { code: 'весна' }],
    ['a percent over 100', { value: 101 }],
    ['a percent of nothing', { value: 0 }],
    ['more free months than the most', { kind: PROMO_KIND.Months, value: MOST_FREE_MONTHS + 1 }],
    ['free months that are not the first payments', { kind: PROMO_KIND.Months, value: 2, span: PROMO_SPAN.Forever }],
    ['a number of payments with no span of payments', { payments: 3 }],
    ['a span of payments with no number', { span: PROMO_SPAN.Payments }],
    ['one payment as a number of payments', { span: PROMO_SPAN.Payments, payments: 1 }],
    ['more payments than the most', { span: PROMO_SPAN.Payments, payments: MOST_PROMO_PAYMENTS + 1 }],
    ['no uses left', { maxUses: 0 }],
    ['an end that is no time', { expiresAt: 'tomorrow' }],
    ['a word that is none of the schema', { free: true }]
  ])('refuses a code %s', (_why, change) => {
    expect(createPromoCodeSchema.safeParse(code(change)).success).toBe(false)
  })

  it('takes a number of payments for the span of payments, cents off, and free months', () => {
    expect(createPromoCodeSchema.safeParse(code({ span: PROMO_SPAN.Payments, payments: 3 })).success).toBe(true)
    expect(createPromoCodeSchema.safeParse(code({ kind: PROMO_KIND.Amount, value: 250 })).success).toBe(true)
    expect(createPromoCodeSchema.safeParse(code({ kind: PROMO_KIND.Months, value: MOST_FREE_MONTHS })).success).toBe(
      true
    )
    expect(
      createPromoCodeSchema.safeParse(
        code({ span: PROMO_SPAN.Forever, maxUses: 1, expiresAt: '2027-02-01T00:00:00.000Z' })
      ).success
    ).toBe(true)
  })

  it('changes what may change, and nothing of the discount or with nothing said', () => {
    expect(changePromoCodeSchema.safeParse({ active: false }).success).toBe(true)
    expect(changePromoCodeSchema.safeParse({ expiresAt: null, maxUses: null, note: 'n' }).success).toBe(true)
    expect(changePromoCodeSchema.safeParse({}).success).toBe(false)
    expect(changePromoCodeSchema.safeParse({ value: 99 }).success).toBe(false)
    expect(changePromoCodeSchema.safeParse({ active: true, kind: 'amount' }).success).toBe(false)
  })
})

describe('the promo code at the checkout (task 17.5)', () => {
  it('is asked of the checkout as text the user typed, and of a change of plan never', () => {
    const plan = { planId: 'plus', period: 'month' }
    expect(startCheckoutSchema.parse({ ...plan, promoCode: ' spring ' })).toEqual({ ...plan, promoCode: 'spring' })
    expect(startCheckoutSchema.safeParse(plan).success).toBe(true)
    expect(startCheckoutSchema.safeParse({ ...plan, promoCode: '' }).success).toBe(false)
    expect(changeSubscriptionSchema.safeParse({ ...plan, promoCode: 'spring' }).success).toBe(false)
  })

  it('is checked for a plan and a period', () => {
    expect(checkPromoCodeSchema.safeParse({ planId: 'plus', period: 'year', code: 'spring' }).success).toBe(true)
    expect(checkPromoCodeSchema.safeParse({ planId: 'plus', period: 'week', code: 'spring' }).success).toBe(false)
    expect(checkPromoCodeSchema.safeParse({ planId: 'plus', period: 'year' }).success).toBe(false)
  })
})
