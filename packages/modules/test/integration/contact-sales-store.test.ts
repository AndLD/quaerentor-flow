import { randomUUID } from 'node:crypto'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PlanCatalog } from '../../src/billing/application/plan-catalog.js'
import { MOST_WAITING_REQUESTS, SalesRequests } from '../../src/billing/application/sales-requests.js'
import { GRANT_FAILURE, PlanGrants } from '../../src/billing/application/plan-grants.js'
import { PrismaCatalogStore } from '../../src/billing/infrastructure/prisma-catalog-store.js'
import { PrismaSalesRequestStore } from '../../src/billing/infrastructure/prisma-sales-request-store.js'
import { PrismaPlanGrantStore } from '../../src/billing/infrastructure/prisma-plan-grant-store.js'
import { UNLIMITED } from '@quaerentor/kernel'
import { createUserLimits, PLANS, planOf } from '../../src/plans/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2027-01-10T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'
const ADMIN = '00000000-0000-4000-8000-0000000000aa'

describe('the plan "Contact sales" in the store (task 17.10)', () => {
  let database: Database
  let drop: () => Promise<void>
  let requests: SalesRequests
  let plans: PlanGrants

  beforeAll(async () => {
    const test = await createTestDatabase('contact_sales')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    const catalog = new PlanCatalog(
      new PrismaCatalogStore(database),
      { makePrice: () => Promise.resolve(null) },
      { limitsOfPlan: (plan) => Promise.resolve(PLANS[planOf(plan)]) },
      { now: () => at },
      randomUUID,
      () => Promise.resolve()
    )
    requests = new SalesRequests(new PrismaSalesRequestStore(database), { now: () => at }, randomUUID)
    plans = new PlanGrants(new PrismaPlanGrantStore(database), catalog, { now: () => at }, randomUUID)
    await createUser(database, ANN, at)
    await createUser(database, ADMIN, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('is in the catalog from the migration, hidden, with no price, after the three plans', async () => {
    const custom = await database.plan.findUnique({ where: { id: 'custom' }, include: { prices: true } })

    expect(custom).toMatchObject({ name: 'Contact sales', position: 4, visible: false, prices: [] })
  })

  it('keeps the requests in the order they came, and deletes one by its id', async () => {
    const first = await requests.send({ name: 'Ann', email: 'ann@example.org', message: 'Forty bots, please.' })
    expect(first.ok).toBe(true)
    const waiting = await requests.waiting()

    expect(waiting).toEqual([
      {
        id: waiting[0]?.id,
        name: 'Ann',
        email: 'ann@example.org',
        message: 'Forty bots, please.',
        createdAt: at.toISOString()
      }
    ])
    const left = await requests.delete(waiting[0]?.id ?? '')
    expect(left).toEqual({ ok: true, value: [] })
    expect((await requests.delete(randomUUID())).ok).toBe(false)
  })

  it('holds the lengths of the form by the table, whatever writes to it, and refuses a request past the most that wait', async () => {
    const row = { id: randomUUID(), name: 'Ann', email: 'ann@example.org', message: 'Hello', createdAt: at }

    await expect(database.salesRequest.create({ data: { ...row, name: '' } })).rejects.toThrow()
    await expect(database.salesRequest.create({ data: { ...row, name: 'x'.repeat(101) } })).rejects.toThrow()
    await expect(database.salesRequest.create({ data: { ...row, message: 'x'.repeat(2001) } })).rejects.toThrow()
    await database.salesRequest.createMany({
      data: Array.from({ length: MOST_WAITING_REQUESTS }, () => ({ ...row, id: randomUUID() }))
    })

    expect((await requests.send({ name: 'Bob', email: 'bob@example.org', message: 'Hi' })).ok).toBe(false)
    expect(await database.salesRequest.count()).toBe(MOST_WAITING_REQUESTS)
    await database.salesRequest.deleteMany()
  })

  it('gives a user the custom plan, and what an admin raised for that customer is what the customer has', async () => {
    const limits = createUserLimits(database, { now: () => at })
    expect((await limits.limitsOf(ANN)).bots).toBe(PLANS.free.bots)

    expect((await plans.give(ANN, { planId: 'custom', endsAt: null }, ADMIN)).ok).toBe(true)
    expect((await database.user.findUnique({ where: { id: ANN } }))?.plan).toBe('custom')
    // The custom plan starts from the free plan's numbers; the customer's own limits are raised on their page
    expect((await limits.limitsOf(ANN)).bots).toBe(PLANS.free.bots)
    expect((await limits.setOverride(ANN, { bots: 40, runsPer24Hours: UNLIMITED })).ok).toBe(true)
    expect((await limits.limitsOf(ANN)).bots).toBe(40)
    expect(await limits.hasPaidPlan(ANN)).toBe(true)
  })

  it('refuses a plan that is not in the catalog and a user that is not there, and changes nothing', async () => {
    expect(await plans.give(ANN, { planId: 'gold', endsAt: null }, ADMIN)).toEqual({
      ok: false,
      error: GRANT_FAILURE.NoSuchPlan
    })
    expect(await plans.give(randomUUID(), { planId: 'plus', endsAt: null }, ADMIN)).toEqual({
      ok: false,
      error: GRANT_FAILURE.NoSuchUser
    })
    expect((await database.user.findUnique({ where: { id: ANN } }))?.plan).toBe('custom')
    // The gift of Plus takes the place of the custom plan, and the customer's raised limits stay
    expect((await plans.give(ANN, { planId: 'plus', endsAt: null }, ADMIN)).ok).toBe(true)
    expect((await database.user.findUnique({ where: { id: ANN } }))?.plan).toBe('plus')
    expect((await createUserLimits(database, { now: () => at }).overrideOf(ANN)).bots).toBe(40)
  })
})
