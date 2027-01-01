import { AUDIT_ACTION, AUDIT_TARGET, type PlanLimits } from '@quaerentor/contracts'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { BadGatewayException, ConflictException, NotFoundException } from '@nestjs/common'
import { GatewayRefused, type PaymentGateway } from '../../src/billing/application/payment-gateway.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { AdminPlansController } from '../../src/billing/interfaces/plans-admin.controller.js'
import { PublicPlansController } from '../../src/billing/interfaces/public-plans.controller.js'
import type { User } from '../../src/accounts/index.js'
import { SalesRequests } from '../../src/billing/application/sales-requests.js'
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

function controllers(gateway: Pick<PaymentGateway, 'makePrice'> = { makePrice: () => Promise.resolve(null) }): {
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
  return {
    admin: new AdminPlansController(catalog),
    open: new PublicPlansController(
      catalog,
      new SalesRequests(
        {
          count: () => Promise.resolve(0),
          add: () => Promise.resolve(),
          all: () => Promise.resolve([]),
          delete: () => Promise.resolve(false)
        },
        { now: () => new Date('2027-01-09T10:00:00Z') },
        () => '00000000-0000-4000-8000-0000000000cc'
      )
    ),
    saved
  }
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

describe('the audit lines of the plans', () => {
  const handlers = AdminPlansController.prototype
  const audit = (handler: 'change' | 'reorder' | 'setPrices' | 'changeLimits'): ReturnType<typeof auditedOf> =>
    auditedOf(Reflect.get(handlers, handler))
  const call = { params: { planId: 'plus' }, body: {}, answer: undefined, note: {} }

  it('name each change with the plan it was done to and what was set', () => {
    expect(audit('change')?.action).toBe(AUDIT_ACTION.PlanChange)
    expect(audit('change')?.of({ ...call, body: { name: 'Plus+', visible: false } })).toEqual({
      type: AUDIT_TARGET.Plan,
      id: 'plus',
      change: { name: 'Plus+', visible: false }
    })
    expect(audit('setPrices')?.action).toBe(AUDIT_ACTION.PlanPrices)
    expect(audit('setPrices')?.of({ ...call, body: { monthCents: 400, yearCents: 2400 } })).toEqual({
      type: AUDIT_TARGET.Plan,
      id: 'plus',
      change: { monthCents: 400, yearCents: 2400 }
    })
    expect(audit('reorder')?.action).toBe(AUDIT_ACTION.PlanOrder)
    expect(audit('reorder')?.of({ ...call, params: {}, body: { ids: ['plus', 'free'] } })).toEqual({
      type: AUDIT_TARGET.Plan,
      id: null,
      change: { ids: ['plus', 'free'] }
    })
    expect(audit('changeLimits')?.action).toBe(AUDIT_ACTION.DefaultsPlanLimits)
    expect(audit('changeLimits')?.of({ ...call, body: NUMBERS })).toEqual({
      type: AUDIT_TARGET.Defaults,
      id: 'plan:plus',
      change: NUMBERS
    })
  })

  it('have no plan when the call names none', () => {
    expect(audit('change')?.of({ ...call, params: {}, body: { name: 'X', visible: true } })).toMatchObject({ id: null })
    expect(audit('setPrices')?.of({ ...call, params: {}, body: {} })).toMatchObject({ id: null })
    expect(audit('changeLimits')?.of({ ...call, params: {}, body: NUMBERS })).toMatchObject({ id: 'plan:' })
  })
})
