import {
  adminPlanSchema,
  changePlanSchema,
  isBigger,
  LOWEST_PRICE_CENTS,
  monthCentsOf,
  MOST_PLAN_NAME,
  MOST_PRICE_CENTS,
  planOrderSchema,
  plansSchema,
  setPlanPricesSchema,
  suggestedYearCents
} from '../../src/index.js'

const LIMITS = {
  bots: 1,
  topicsPerBot: 2,
  runsPer24Hours: 2,
  fixedItemsPerBot: 0,
  retentionDays: 14,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 1
}

describe('the prices of the plans (task 17.2)', () => {
  it('are whole cents from the lowest price the gateway sells at to the most, and nothing else', () => {
    expect(setPlanPricesSchema.safeParse({ monthCents: LOWEST_PRICE_CENTS, yearCents: MOST_PRICE_CENTS }).success).toBe(
      true
    )
    for (const monthCents of [0, 99, -300, 300.5, MOST_PRICE_CENTS + 1, '300', Number.NaN]) {
      expect(setPlanPricesSchema.safeParse({ monthCents, yearCents: 1800 }).success).toBe(false)
    }
    expect(setPlanPricesSchema.safeParse({ monthCents: 300 }).success).toBe(false)
    expect(setPlanPricesSchema.safeParse({ monthCents: 300, yearCents: 1800, currency: 'EUR' }).success).toBe(false)
    expect(LOWEST_PRICE_CENTS).toBe(100)
  })

  it('offer a year at half of twelve months', () => {
    expect([300, 700, 450].map(suggestedYearCents)).toEqual([1800, 4200, 2700])
  })

  it('are shown on the website in dollars of the one currency, with none for a period that a plan has no price for', () => {
    const plan = { id: 'free', name: 'Free', limits: LIMITS, prices: { month: null, year: null } }
    const paid = {
      ...plan,
      id: 'plus',
      prices: { month: { amountCents: 300, currency: 'USD' }, year: { amountCents: 1800, currency: 'USD' } }
    }

    expect(plansSchema.safeParse({ plans: [plan, paid] }).success).toBe(true)
    expect(
      plansSchema.safeParse({
        plans: [{ ...paid, prices: { month: { amountCents: 300, currency: 'EUR' }, year: null } }]
      }).success
    ).toBe(false)
    expect(plansSchema.safeParse({ plans: [{ id: 'free', limits: LIMITS }] }).success).toBe(false)
  })
})

describe('the catalog of the plans (task 17.2)', () => {
  it('names a plan with 1 to the most characters, trimmed, and a visibility', () => {
    expect(changePlanSchema.parse({ name: '  Plus  ', visible: false })).toEqual({ name: 'Plus', visible: false })
    for (const name of ['', '   ', 'x'.repeat(MOST_PLAN_NAME + 1)]) {
      expect(changePlanSchema.safeParse({ name, visible: true }).success).toBe(false)
    }
    expect(changePlanSchema.safeParse({ name: 'x'.repeat(MOST_PLAN_NAME), visible: true }).success).toBe(true)
    expect(changePlanSchema.safeParse({ name: 'Plus' }).success).toBe(false)
  })

  it('takes an order that names at least one plan, and a plan of the admin area with its place from 1', () => {
    expect(planOrderSchema.safeParse({ ids: ['free', 'plus'] }).success).toBe(true)
    expect(planOrderSchema.safeParse({ ids: [] }).success).toBe(false)
    const plan = {
      id: 'free',
      name: 'Free',
      position: 1,
      visible: true,
      paid: false,
      limits: LIMITS,
      prices: { month: null, year: null }
    }
    expect(adminPlanSchema.safeParse(plan).success).toBe(true)
    expect(adminPlanSchema.safeParse({ ...plan, position: 0 }).success).toBe(false)
  })
})

describe('the size of a plan (task 17.7)', () => {
  it('sizes a plan by the price of a month, else by a twelfth of its year, and nothing by none', () => {
    expect(monthCentsOf({ month: 300, year: 1800 })).toBe(300)
    expect(monthCentsOf({ month: null, year: 1800 })).toBe(150)
    expect(monthCentsOf({ month: null, year: null })).toBe(0)
  })

  it('orders the plans by the price of a month, and a year above a month of the same plan', () => {
    expect(isBigger({ monthCents: 300, period: 'month' }, { monthCents: 700, period: 'month' })).toBe(true)
    expect(isBigger({ monthCents: 300, period: 'month' }, { monthCents: 300, period: 'year' })).toBe(true)
    expect(isBigger({ monthCents: 300, period: 'year' }, { monthCents: 300, period: 'month' })).toBe(false)
  })
})
