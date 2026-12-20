import { randomUUID } from 'node:crypto'
import { PrismaDashboardStore } from '../../src/admin-dashboard/infrastructure/prisma-dashboard-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the store of the dashboard', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaDashboardStore
  const day = (date: number): Date => new Date(Date.UTC(2026, 11, date, 10))
  const user = randomUUID()
  const [news, gone] = [randomUUID(), randomUUID()]
  const failed = randomUUID()
  const undelivered = randomUUID()

  async function run(id: string, state: string, trigger: string, at: Date, stages = {}): Promise<void> {
    await database.run.create({
      data: { id, botId: news, userId: user, botVersion: 1, trigger, state, stages, createdAt: at, updatedAt: at }
    })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('dashboard_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaDashboardStore(database)
    await database.user.create({
      data: { id: user, email: 'ann@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: day(1) }
    })
    for (const [id, name, runnerGroup, deletedAt] of [
      [news, 'News', 'web', null],
      [gone, 'Gone', 'old', day(9)]
    ] as const) {
      await database.bot.create({
        data: {
          id,
          userId: user,
          name,
          state: 'active',
          version: 1,
          runnerGroup,
          createdAt: day(1),
          updatedAt: day(1),
          deletedAt
        }
      })
    }
    await run(randomUUID(), 'failed', 'scheduled', day(1))
    await run(failed, 'failed', 'scheduled', day(5), {
      search: { state: 'done' },
      writing: { state: 'failed', error: 'the model is down' }
    })
    // Stages of a shape that is not read say nothing
    await run(undelivered, 'not_delivered', 'manual', day(6), { search: 'odd' })
    await run(randomUUID(), 'published', 'manual', day(6))
    await run(randomUUID(), 'failed', 'preview', day(6))
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('counts the runs since a moment, previews aside, and lists the failed ones newest first with why', async () => {
    const runs = await store.runsSince(day(3), 10)

    expect(runs).toMatchObject({ total: 3, failed: 2 })
    expect(runs.failures.map(({ runId, state, error }) => [runId, state, error])).toEqual([
      [undelivered, 'not_delivered', null],
      [failed, 'failed', 'the model is down']
    ])
    expect(runs.failures[0]).toMatchObject({ botName: 'News', ownerEmail: 'ann@example.com', at: day(6) })
    expect((await store.runsSince(day(3), 1)).failures).toHaveLength(1)
    // A failed run whose stages keep no reason
    expect((await store.runsSince(day(1), 10)).failures.at(-1)?.error).toBeNull()
  })

  it('knows the runner groups of the bots that are not deleted, and the size of the database', async () => {
    expect(await store.runnerGroups()).toEqual(['web'])
    expect(await store.databaseBytes()).toBeGreaterThan(1_000_000)
  })

  it('counts the emails sent since a time, and how many bounced or drew a complaint', async () => {
    const log = (status: string, at: Date): Promise<unknown> =>
      database.emailLog.create({ data: { id: randomUUID(), template: 'run.failed', status, at } })
    await log('sent', day(1))
    await log('sent', day(5))
    await log('delivered', day(5))
    await log('bounced', day(5))
    await log('complained', day(6))

    await expect(store.emailRates(day(3))).resolves.toEqual({ sent: 4, bounced: 1, complained: 1 })
    await expect(store.emailRates(day(1))).resolves.toEqual({ sent: 5, bounced: 1, complained: 1 })
  })

  it('says that the cap of users is reached only when one is set and the active accounts fill it', async () => {
    const active = await database.user.count({ where: { access: 'active' } })
    const capOf = (cap: number | null): Promise<unknown> =>
      database.signUpSettings.upsert({
        where: { id: 1 },
        create: { id: 1, open: true, waitingList: false, cap, updatedAt: day(1) },
        update: { cap }
      })

    await expect(store.userCapReached()).resolves.toBe(false)
    await capOf(null)
    await expect(store.userCapReached()).resolves.toBe(false)
    await capOf(active + 1)
    await expect(store.userCapReached()).resolves.toBe(false)
    await capOf(active)
    await expect(store.userCapReached()).resolves.toBe(true)
  })
})
