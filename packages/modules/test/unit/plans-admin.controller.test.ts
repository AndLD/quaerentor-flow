import { BadGatewayException, ConflictException, NotFoundException } from '@nestjs/common'
import { GatewayRefused, type PaymentGateway } from '../../src/billing/application/payment-gateway.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { AdminPlansController } from '../../src/billing/interfaces/plans-admin.controller.js'
import { PublicPlansController } from '../../src/billing/interfaces/public-plans.controller.js'
import type { User } from '../../src/accounts/index.js'
import type { PlanLimits } from '@quaerentor/contracts'
import { PLANS } from '../../src/plans/index.js'
import { MemoryCatalog } from '../support/memory-catalog.js'

const NUMBERS: PlanLimits = {
  bots: 2,
  topicsPerBot: 10,
  runsPer24Hours: 5,
  fixedItemsPerBot: 3,
  retentionDays: 30,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 3
}
const ADMIN = { id: '00000000-0000-4000-8000-0000000000aa' } as User

function controllers(gateway: PaymentGateway = { makePrice: () => Promise.resolve(null) }): {
  admin: AdminPlansController
  open: PublicPlansController
  saved: unknown[]
} {
  const saved: unknown[] = []
  const catalog = new PlanCatalog(
    new MemoryCatalog([
      { id: 'free', name: 'Free' },
      { id: 'plus', name: 'Plus', prices: [300, 1800] }
    ]),
    gateway,
    { limitsOfPlan: (plan) => Promise.resolve(PLANS[plan as keyof typeof PLANS]) },
    { now: () => new Date('2027-01-09T10:00:00Z') },
    () => '00000000-0000-4000-8000-0000000000bb',
    (plan, limits) => Promise.resolve(void saved.push([plan, limits]))
  )
  return { admin: new AdminPlansController(catalog), open: new PublicPlansController(catalog), saved }
}

describe('the routes of the plans (task 17.2)', () => {
  it('answer the list of the website and the list of the admin area from the catalog', async () => {
    const { admin, open } = controllers()

    expect((await open.list()).plans.map(({ id }) => id)).toEqual(['free', 'plus'])
    expect((await admin.list()).plans.map(({ id }) => id)).toEqual(['free', 'plus'])
  })

  it('answer a change of one plan with the plan, and of the order with all of them', async () => {
    const { admin } = controllers()

    expect((await admin.change('plus', { name: 'Plus+', visible: true })).plan.name).toBe('Plus+')
    expect((await admin.reorder({ ids: ['plus', 'free'] })).plans.map(({ id }) => id)).toEqual(['plus', 'free'])
    expect(
      (await admin.setPrices('plus', { monthCents: 350, yearCents: 1800 }, ADMIN)).plan.prices.month?.amountCents
    ).toBe(350)
    expect(await admin.changeLimits('plus', { ...NUMBERS, bots: 9 })).toEqual({ changed: true })
  })

  it('tell each refusal by its status: 404 for a plan that is not there, 409 for the free plan’s price and for an order that is not whole', async () => {
    const { admin } = controllers()

    await expect(admin.change('gone', { name: 'G', visible: true })).rejects.toBeInstanceOf(NotFoundException)
    await expect(admin.changeLimits('gone', NUMBERS)).rejects.toBeInstanceOf(NotFoundException)
    await expect(admin.setPrices('free', { monthCents: 1, yearCents: 6 }, ADMIN)).rejects.toBeInstanceOf(
      ConflictException
    )
    await expect(admin.reorder({ ids: ['free'] })).rejects.toBeInstanceOf(ConflictException)
  })

  it('tell 502 when the gateway refuses, and keep the price', async () => {
    const { admin } = controllers({ makePrice: () => Promise.reject(new GatewayRefused('no')) })

    await expect(admin.setPrices('plus', { monthCents: 350, yearCents: 1800 }, ADMIN)).rejects.toBeInstanceOf(
      BadGatewayException
    )
    expect((await admin.list()).plans[1]?.prices.month?.amountCents).toBe(300)
  })
})
