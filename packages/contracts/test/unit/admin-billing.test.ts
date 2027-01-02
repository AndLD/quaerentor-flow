import {
  adminDiscountSchema,
  billingSearchSchema,
  DISCOUNT_KIND,
  isPlanEndCause,
  PLAN_END_CAUSE
} from '../../src/index.js'

describe('the contracts of the admins’ page of billing (task 17.8)', () => {
  it('knows each cause a paid plan ended for, and no other word', () => {
    for (const cause of Object.values(PLAN_END_CAUSE)) expect(isPlanEndCause(cause)).toBe(true)
    for (const other of ['a card number', '', undefined, null, 3]) expect(isPlanEndCause(other)).toBe(false)
  })

  it('holds a discount to a kind, a positive value and a count of payments left or none', () => {
    const percent = { code: 'SPRING', kind: DISCOUNT_KIND.Percent, value: 20, paymentsLeft: null }

    expect(adminDiscountSchema.safeParse(percent).success).toBe(true)
    expect(adminDiscountSchema.safeParse({ ...percent, paymentsLeft: 2 }).success).toBe(true)
    expect(adminDiscountSchema.safeParse({ ...percent, kind: 'cash' }).success).toBe(false)
    expect(adminDiscountSchema.safeParse({ ...percent, value: 0 }).success).toBe(false)
    expect(adminDiscountSchema.safeParse({ ...percent, paymentsLeft: 0 }).success).toBe(false)
  })

  it('asks for a mode, and a user as an id or as letters enough to never list everyone', () => {
    expect(billingSearchSchema.safeParse({ mode: 'live' }).success).toBe(true)
    expect(billingSearchSchema.safeParse({}).success).toBe(false)
    expect(billingSearchSchema.safeParse({ mode: 'live', user: 'an' }).success).toBe(false)
    expect(billingSearchSchema.safeParse({ mode: 'live', user: 'ann@' }).success).toBe(true)
    expect(billingSearchSchema.safeParse({ mode: 'live', card: '4242' }).success).toBe(false)
  })
})
