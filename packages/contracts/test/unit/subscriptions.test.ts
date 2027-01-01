import {
  billingQueue,
  BUYING,
  buyingStatusSchema,
  checkoutSchema,
  setBuyingSchema,
  startCheckoutSchema,
  subscriptionSchema,
  UNPAID_REGIONS
} from '../../src/index.js'

const TAG = '5f0e8c1e-2b1d-4c61-9d0a-6f7e1c2b3a4d'

describe('the queue of the billing (task 17.3)', () => {
  it('takes the one task of the job, and nothing else', () => {
    expect(billingQueue.parse({ task: 'settle' })).toEqual({ task: 'settle' })
    expect(() => billingQueue.parse({ task: 'anything' })).toThrow()
  })
})

describe('the switch of buying (task 17.3)', () => {
  it('names a tag exactly when buying is open for a tag', () => {
    expect(setBuyingSchema.safeParse({ position: BUYING.Tagged, tagId: TAG }).success).toBe(true)
    expect(setBuyingSchema.safeParse({ position: BUYING.Closed, tagId: null }).success).toBe(true)
    expect(setBuyingSchema.safeParse({ position: BUYING.Everyone, tagId: null }).success).toBe(true)
    expect(setBuyingSchema.safeParse({ position: BUYING.Tagged, tagId: null }).success).toBe(false)
    expect(setBuyingSchema.safeParse({ position: BUYING.Everyone, tagId: TAG }).success).toBe(false)
    expect(setBuyingSchema.safeParse({ position: 'open', tagId: null }).success).toBe(false)
  })
})

describe('the regions where no payment is taken (task 17.3)', () => {
  it('hold the 32 of the gateway, each once, with the four regions of Ukraine and Crimea', () => {
    expect(UNPAID_REGIONS).toHaveLength(32)
    expect(new Set(UNPAID_REGIONS).size).toBe(32)
    for (const region of ['UA-43', 'UA-14', 'UA-09', 'UA-65', 'UA-23', 'RU', 'BY'])
      expect(UNPAID_REGIONS).toContain(region)
    expect(buyingStatusSchema.safeParse({ open: true, unpaidRegions: ['XX'] }).success).toBe(false)
  })
})

describe('the checkout and the subscription (task 17.3)', () => {
  it('asks for a plan and a period, and answers an address', () => {
    expect(startCheckoutSchema.safeParse({ planId: 'plus', period: 'month' }).success).toBe(true)
    expect(startCheckoutSchema.safeParse({ planId: 'plus', period: 'week' }).success).toBe(false)
    expect(startCheckoutSchema.safeParse({ planId: '', period: 'year' }).success).toBe(false)
    expect(checkoutSchema.safeParse({ url: 'https://pay.example/c/1' }).success).toBe(true)
    expect(checkoutSchema.safeParse({ url: 'not an address' }).success).toBe(false)
  })

  it('keeps the mode of a subscription, test or live', () => {
    const subscription = {
      planId: 'pro',
      period: 'year',
      state: 'active',
      mode: 'test',
      price: { amountCents: 4200, currency: 'USD' },
      periodEnd: '2027-02-01T00:00:00.000Z',
      next: null
    }
    expect(subscriptionSchema.safeParse(subscription).success).toBe(true)
    expect(subscriptionSchema.safeParse({ ...subscription, mode: 'sandbox' }).success).toBe(false)
    expect(subscriptionSchema.safeParse({ ...subscription, state: 'past_due' }).success).toBe(false)
    expect(subscriptionSchema.safeParse({ ...subscription, price: undefined }).success).toBe(false)
    const waiting = { planId: 'plus', period: 'month', price: { amountCents: 300, currency: 'USD' } }
    expect(subscriptionSchema.safeParse({ ...subscription, next: waiting }).success).toBe(true)
    expect(subscriptionSchema.safeParse({ ...subscription, next: { ...waiting, price: undefined } }).success).toBe(
      false
    )
  })
})
