import { PAYMENT_MODE, PLAN_PERIOD } from '@quaerentor/contracts'
import { type CheckoutToMake, GatewayRefused } from '../../src/billing/application/payment-gateway.js'
import { CreemGateway } from '../../src/billing/infrastructure/creem-gateway.js'
import { CreemStub } from '../support/creem-stub.js'

// The discounts of promo codes at Creem (task 17.5). NOT RECORDED: the shape of the discount and of the checkout's `discount_code` is from the
// documentation, and the stub that answers is the one of 17.3; the payments of 17.15 replace both.

const NOW = new Date('2027-01-10T12:00:00Z')
const ENDS = new Date('2027-01-10T13:00:00Z')

function creem(): { gateway: CreemGateway; stub: CreemStub } {
  const stub = new CreemStub('whsec', () => NOW)
  return {
    gateway: new CreemGateway(
      { environment: PAYMENT_MODE.Test, apiKey: 'k', webhookSecret: 'whsec', apiUrl: 'https://creem.stub' },
      stub.send
    ),
    stub
  }
}

const checkout = (
  discount: { offCents: number; payments: number | null } | null,
  period: 'month' | 'year' = PLAN_PERIOD.Month
): CheckoutToMake => ({
  checkoutId: '00000000-0000-4000-8000-000000000001',
  testOffer: null,
  planId: 'plus',
  period,
  amountCents: period === PLAN_PERIOD.Month ? 300 : 1800,
  currency: 'USD',
  email: 'ann@example.com',
  returnUrl: 'https://quaerentor.test/plans',
  ...(discount !== null && { discount: { ...discount, expiresAt: ENDS } })
})

describe('the discount of a checkout at Creem (task 17.5)', () => {
  it('is made under a random code of its own, bound to the product, for one use, ending with the checkout, and the checkout is made with it', async () => {
    const { gateway, stub } = creem()
    await gateway.startCheckout(checkout({ offCents: 150, payments: 1 }))
    const [discount] = [...stub.discounts.values()]
    expect(stub.discounts.size).toBe(1)
    expect(discount).toMatchObject({
      type: 'fixed',
      amount: 150,
      currency: 'USD',
      duration: 'once',
      max_redemptions: 1,
      expiry_date: ENDS.toISOString(),
      applies_to_products: ['prod_plus_monthly']
    })
    expect(discount?.code).toMatch(/^QF[0-9A-F]{20}$/)
    // Not the words of the service's code, and not the same for two checkouts
    const [checkoutMade] = [...stub.checkouts.values()]
    expect(checkoutMade?.discount_code).toBe(discount?.code)
    await gateway.startCheckout({
      ...checkout({ offCents: 150, payments: 1 }),
      checkoutId: '00000000-0000-4000-8000-000000000002'
    })
    const codes = [...stub.discounts.keys()]
    expect(new Set(codes).size).toBe(2)
  })

  it('counts the payments it lasts in months, a yearly payment as twelve, and says forever for every payment', async () => {
    const { gateway, stub } = creem()
    await gateway.startCheckout(checkout({ offCents: 100, payments: 3 }))
    await gateway.startCheckout(checkout({ offCents: 100, payments: 2 }, PLAN_PERIOD.Year))
    await gateway.startCheckout(checkout({ offCents: 100, payments: null }))
    expect([...stub.discounts.values()].map(({ duration, duration_in_months: months }) => [duration, months])).toEqual([
      ['repeating', 3],
      ['repeating', 24],
      ['forever', undefined]
    ])
  })

  it('makes no discount for a checkout at the price shown', async () => {
    const { gateway, stub } = creem()
    await gateway.startCheckout(checkout(null))
    expect(stub.discounts.size).toBe(0)
    expect([...stub.checkouts.values()][0]?.discount_code).toBeNull()
  })

  it('refuses a discount that would take the payment below $1.00, before anything is asked of Creem, and one that takes nothing', async () => {
    const { gateway, stub } = creem()
    await expect(gateway.startCheckout(checkout({ offCents: 201, payments: 1 }))).rejects.toBeInstanceOf(GatewayRefused)
    await expect(gateway.startCheckout(checkout({ offCents: 0, payments: 1 }))).rejects.toBeInstanceOf(GatewayRefused)
    expect(stub.discounts.size).toBe(0)
    expect(stub.checkouts.size).toBe(0)
    // The whole of what may come off is taken
    await gateway.startCheckout(checkout({ offCents: 200, payments: 1 }))
    expect(stub.checkouts.size).toBe(1)
  })

  it('is refused whole when Creem refuses the discount, and no checkout is made', async () => {
    const { gateway, stub } = creem()
    stub.failNext = { status: 400, message: 'discount is not valid' }
    await expect(gateway.startCheckout(checkout({ offCents: 100, payments: 1 }))).rejects.toThrow(
      /discount is not valid/
    )
    expect(stub.checkouts.size).toBe(0)
  })

  it('says it takes no price below $1.00 and changes no discounted subscription until that is proved', () => {
    const { gateway } = creem()
    expect(gateway.lowestPaymentCents).toBe(100)
    expect(gateway.changesWhileDiscounted).toBe(false)
  })
})
