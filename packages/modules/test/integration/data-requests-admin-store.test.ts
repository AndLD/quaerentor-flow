import { PrismaDataRequestsAdminStore } from '../../src/admin-data-requests/infrastructure/prisma-data-requests-admin-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

const DAY = new Date('2026-12-23T00:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000

describe('the ledger of the data requests and the block list, in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaDataRequestsAdminStore

  beforeAll(async () => {
    const test = await createTestDatabase('data_requests_admin_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaDataRequestsAdminStore(database)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    await database.dataRequestDay.deleteMany()
    await database.blockedDomain.deleteMany()
  })

  it('has no domain and no total before any call', async () => {
    expect(await store.hosts(DAY, 10)).toEqual({ hosts: [], total: 0 })
  })

  it('sums the days since the first one asked for, the domains with the most problems first, and takes the last problem of the newest day', async () => {
    const early = new Date(DAY.getTime() - 2 * DAY_MS + 3600_000)
    const late = new Date(DAY.getTime() + 7200_000)
    await database.dataRequestDay.createMany({
      data: [
        {
          host: 'a.example',
          day: new Date(DAY.getTime() - 2 * DAY_MS),
          calls: 4,
          failures: 1,
          refusals: 0,
          lastProblemAt: early,
          lastKind: 'failed',
          lastReason: 'status',
          lastStatus: 500
        },
        {
          host: 'a.example',
          day: DAY,
          calls: 2,
          failures: 0,
          refusals: 1,
          lastProblemAt: late,
          lastKind: 'refused',
          lastReason: 'timeout'
        },
        { host: 'b.example', day: DAY, calls: 30, failures: 0, refusals: 0 },
        {
          host: 'c.example',
          day: DAY,
          calls: 1,
          failures: 1,
          refusals: 0,
          lastProblemAt: late,
          lastKind: 'unknown',
          lastReason: 'unknown'
        },
        { host: 'old.example', day: new Date(DAY.getTime() - 40 * DAY_MS), calls: 9, failures: 9, refusals: 0 }
      ]
    })

    const since = new Date(DAY.getTime() - 3 * DAY_MS)
    const { hosts, total } = await store.hosts(since, 10)
    expect(total).toBe(3)
    expect(hosts.map(({ host, calls, failures, refusals }) => [host, calls, failures, refusals])).toEqual([
      ['a.example', 6, 1, 1],
      ['c.example', 1, 1, 0],
      ['b.example', 30, 0, 0]
    ])
    expect(hosts[0]?.lastProblem).toEqual({ kind: 'refused', reason: 'timeout', status: null, at: late })
    // What this code does not know is no problem, rather than a failure of the page
    expect(hosts[1]?.lastProblem).toBeNull()
    expect(hosts[2]?.lastProblem).toBeNull()
    const page = await store.hosts(since, 2)
    expect([page.hosts.length, page.total]).toEqual([2, 3])
  })

  it('keeps a domain once, lists the newest first, and takes one off only when it was there', async () => {
    await store.block('first.example', new Date('2026-12-20T10:00:00Z'))
    await store.block('second.example', new Date('2026-12-21T10:00:00Z'))
    await store.block('first.example', new Date('2026-12-22T10:00:00Z'))
    expect((await store.blocked()).map(({ domain }) => domain)).toEqual(['second.example', 'first.example'])
    expect((await store.blocked())[1]?.blockedAt).toEqual(new Date('2026-12-20T10:00:00Z'))

    expect(await store.unblock('first.example')).toBe(true)
    expect(await store.unblock('first.example')).toBe(false)
    expect(await store.blocked()).toHaveLength(1)
  })
})
