import { PLAN_PERIOD, PROMO_KIND, PROMO_SPAN } from '@quaerentor/contracts'
import { runningDiscount, type UsedPromo } from '../../src/billing/application/subscription-discounts.js'

const promo = (rest: Partial<UsedPromo> = {}): UsedPromo => ({
  code: 'SPRING',
  kind: PROMO_KIND.Percent,
  value: 20,
  span: PROMO_SPAN.Forever,
  payments: null,
  ...rest
})

describe('the discount a subscription still runs under (task 17.8, the promo codes of 17.5)', () => {
  it('takes a percent off every payment for a code that lasts for all of them, whatever was paid', () => {
    expect(runningDiscount(promo(), PLAN_PERIOD.Month, 1000, 7)).toEqual({
      code: 'SPRING',
      kind: 'percent',
      value: 20,
      paymentsLeft: null,
      offCents: 200
    })
  })

  it('counts the payments left of a code that lasts for some, and ends with the last', () => {
    const some = promo({ span: PROMO_SPAN.Payments, payments: 3 })

    expect(runningDiscount(some, PLAN_PERIOD.Month, 1000, 0)?.paymentsLeft).toBe(3)
    expect(runningDiscount(some, PLAN_PERIOD.Month, 1000, 2)?.paymentsLeft).toBe(1)
    expect(runningDiscount(some, PLAN_PERIOD.Month, 1000, 3)).toBeNull()
  })

  it('ends a code of the first payment once the first is paid', () => {
    const first = promo({ span: PROMO_SPAN.First })

    expect(runningDiscount(first, PLAN_PERIOD.Month, 1000, 0)?.paymentsLeft).toBe(1)
    expect(runningDiscount(first, PLAN_PERIOD.Month, 1000, 1)).toBeNull()
  })

  it('says an amount off in cents, and free months as the months, and takes the whole monthly price off for them', () => {
    const amount = runningDiscount(promo({ kind: PROMO_KIND.Amount, value: 150 }), PLAN_PERIOD.Month, 1000, 0)
    const months = runningDiscount(
      promo({ kind: PROMO_KIND.Months, value: 2, span: PROMO_SPAN.First }),
      PLAN_PERIOD.Month,
      1000,
      1
    )

    expect(amount).toMatchObject({ kind: 'amount', value: 150, offCents: 150 })
    expect(months).toMatchObject({ kind: 'free_months', value: 2, paymentsLeft: 1, offCents: 900 })
  })

  it('takes a share of a year’s price off for the free months of a yearly plan, and for one payment alone', () => {
    const months = runningDiscount(
      promo({ kind: PROMO_KIND.Months, value: 3, span: PROMO_SPAN.First }),
      PLAN_PERIOD.Year,
      12000,
      0
    )

    expect(months).toMatchObject({ paymentsLeft: 1, offCents: 3000 })
  })

  it('runs under none when the price leaves nothing to take off', () => {
    expect(runningDiscount(promo({ kind: PROMO_KIND.Amount, value: 50 }), PLAN_PERIOD.Month, 100, 0)).toBeNull()
  })
})
