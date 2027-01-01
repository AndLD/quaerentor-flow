import { HttpException, NotFoundException } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  contactSalesSchema,
  MOST_SALES_MESSAGE,
  MOST_SALES_NAME
} from '@quaerentor/contracts'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { MOST_WAITING_REQUESTS, SalesRequests } from '../../src/billing/application/sales-requests.js'
import { UserPlans } from '../../src/billing/application/user-plans.js'
import { PublicPlansController } from '../../src/billing/interfaces/public-plans.controller.js'
import { SalesAdminController } from '../../src/billing/interfaces/sales-admin.controller.js'
import { PLAN, PLANS, isPricedPlan } from '../../src/plans/index.js'
import { MemoryCatalog } from '../support/memory-catalog.js'
import { MemorySalesRequests } from '../support/memory-sales-requests.js'

const AT = new Date('2027-01-10T10:00:00Z')
const FORM = { name: 'Ann', email: 'ann@example.org', message: 'We need 40 bots.' }
const ID = '00000000-0000-4000-8000-0000000000dd'

function setup(shown: boolean): {
  open: PublicPlansController
  admin: SalesAdminController
  store: MemorySalesRequests
  users: Map<string, string>
  catalog: PlanCatalog
} {
  const store = new MemorySalesRequests()
  const catalog = new PlanCatalog(
    new MemoryCatalog([
      { id: 'free', name: 'Free' },
      { id: 'plus', name: 'Plus', prices: [300, 1800] },
      { id: 'custom', name: 'Contact sales', visible: shown }
    ]),
    { makePrice: () => Promise.resolve(null) },
    { limitsOfPlan: (plan) => Promise.resolve(PLANS[plan as keyof typeof PLANS]) },
    { now: () => AT },
    () => 'price',
    () => Promise.resolve()
  )
  let next = 0
  const requests = new SalesRequests(
    store,
    { now: () => AT },
    () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`
  )
  const users = new Map([[ID, 'free']])
  const plans = new UserPlans(
    { set: (id, plan) => Promise.resolve(users.has(id) && (users.set(id, plan), true)) },
    catalog
  )
  return {
    open: new PublicPlansController(catalog, requests),
    admin: new SalesAdminController(requests, plans),
    store,
    users,
    catalog
  }
}

describe('the plan "Contact sales" (task 17.10)', () => {
  it('has no price to set, and gives the limits of the free plan until an admin raises them for a customer', () => {
    expect(isPricedPlan(PLAN.Custom)).toBe(false)
    expect(isPricedPlan(PLAN.Free)).toBe(false)
    expect(isPricedPlan(PLAN.Plus)).toBe(true)
    expect(PLANS[PLAN.Custom]).toEqual(PLANS[PLAN.Free])
  })

  it('is left out of the website’s list while it is hidden, and in it once an admin shows it', async () => {
    expect((await setup(false).open.list()).plans.map(({ id }) => id)).toEqual(['free', 'plus'])
    expect((await setup(true).open.list()).plans.map(({ id }) => id)).toEqual(['free', 'plus', 'custom'])
    expect((await setup(false).admin.list()).requests).toEqual([])
  })

  it('takes the form only while the card is shown, and keeps what was written with its time', async () => {
    const hidden = setup(false)
    await expect(hidden.open.contact(FORM)).rejects.toBeInstanceOf(NotFoundException)
    expect(hidden.store.rows).toHaveLength(0)

    const shown = setup(true)
    expect(await shown.open.contact(FORM)).toEqual({ sent: true })
    expect((await shown.admin.list()).requests).toEqual([
      { id: '00000000-0000-4000-8000-000000000001', ...FORM, createdAt: AT.toISOString() }
    ])
  })

  it('refuses a new request with 429 while the most wait for an answer, and takes one again after a deletion', async () => {
    const { open, admin, store } = setup(true)
    for (let index = 0; index < MOST_WAITING_REQUESTS; index++) {
      store.rows.push({ id: `00000000-0000-4000-8000-1${String(index).padStart(11, '0')}`, ...FORM, createdAt: AT })
    }

    const refusal = await open.contact(FORM).catch((error: unknown) => error)
    expect(refusal).toBeInstanceOf(HttpException)
    expect((refusal as HttpException).getStatus()).toBe(429)

    const first = store.rows[0]?.id ?? ''
    expect((await admin.delete(first)).requests).toHaveLength(MOST_WAITING_REQUESTS - 1)
    expect(await open.contact(FORM)).toEqual({ sent: true })
  })

  it('deletes a request by its id, and answers 404 for one that is not there', async () => {
    const { open, admin } = setup(true)
    await open.contact(FORM)
    const [waiting] = (await admin.list()).requests

    expect((await admin.delete(waiting?.id ?? '')).requests).toEqual([])
    await expect(admin.delete(waiting?.id ?? '')).rejects.toBeInstanceOf(NotFoundException)
  })

  it('gives a user a plan of the catalog, the custom one included, and refuses a plan or a user that is not there', async () => {
    const { admin, users } = setup(false)

    expect(await admin.give(ID, { plan: 'custom' })).toEqual({ plan: 'custom' })
    expect(users.get(ID)).toBe('custom')
    await expect(admin.give(ID, { plan: 'gold' })).rejects.toMatchObject({ status: 404 })
    await expect(admin.give('00000000-0000-4000-8000-0000000000ee', { plan: 'plus' })).rejects.toMatchObject({
      status: 404
    })
    expect(users.get(ID)).toBe('custom')
  })

  it('refuses a price of the custom plan, which is agreed with each customer', async () => {
    const { catalog } = setup(true)

    const refused = await catalog.setPrices('custom', { monthCents: 500, yearCents: 3000 }, ID)
    expect(refused.ok).toBe(false)
    expect((await catalog.listForAdmin()).plans.find(({ id }) => id === 'custom')?.paid).toBe(false)
  })
})

describe('what the form of "Contact sales" takes (the contract)', () => {
  it('cuts each field to length and refuses an empty one or an address that is none', () => {
    expect(contactSalesSchema.safeParse(FORM).success).toBe(true)
    expect(contactSalesSchema.safeParse({ ...FORM, name: 'x'.repeat(MOST_SALES_NAME + 1) }).success).toBe(false)
    expect(contactSalesSchema.safeParse({ ...FORM, message: 'x'.repeat(MOST_SALES_MESSAGE + 1) }).success).toBe(false)
    expect(contactSalesSchema.safeParse({ ...FORM, message: '   ' }).success).toBe(false)
    expect(contactSalesSchema.safeParse({ ...FORM, email: 'not an address' }).success).toBe(false)
    expect(contactSalesSchema.safeParse({ ...FORM, extra: 1 }).success).toBe(false)
    expect(contactSalesSchema.parse({ ...FORM, name: '  Ann  ' }).name).toBe('Ann')
  })
})

describe('the audit lines of the requests and of a gift of a plan', () => {
  const handlers = SalesAdminController.prototype
  const audit = (handler: 'delete' | 'give'): ReturnType<typeof auditedOf> => auditedOf(Reflect.get(handlers, handler))

  it('name the request by its id and none of the words that a visitor wrote', () => {
    expect(audit('delete')?.action).toBe(AUDIT_ACTION.SalesRequestDelete)
    expect(audit('delete')?.of({ params: { requestId: ID }, body: {}, answer: undefined, note: {} })).toEqual({
      type: AUDIT_TARGET.SalesRequest,
      id: ID,
      change: {}
    })
  })

  it('have no target when the call names none', () => {
    expect(audit('delete')?.of({ params: {}, body: {}, answer: undefined, note: {} })).toMatchObject({ id: null })
    expect(audit('give')?.of({ params: {}, body: { plan: 'custom' }, answer: undefined, note: {} })).toMatchObject({
      id: null
    })
  })

  it('name the user and the plan given', () => {
    expect(audit('give')?.action).toBe(AUDIT_ACTION.UserPlanGive)
    expect(
      audit('give')?.of({ params: { userId: ID }, body: { plan: 'custom' }, answer: undefined, note: {} })
    ).toEqual({
      type: AUDIT_TARGET.User,
      id: ID,
      change: { plan: 'custom' }
    })
  })
})
