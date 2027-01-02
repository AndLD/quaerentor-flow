import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaMaintenanceRepository } from '../../src/site/infrastructure/prisma-maintenance-repository.js'
import { createTestDatabase } from './support/test-database.js'

const SET = new Date('2026-12-12T09:00:00Z')
const STARTS = new Date('2026-12-14T10:00:00Z')
const END = new Date('2026-12-14T12:00:00Z')

describe('the repository of the maintenance mode', () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('maintenance')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  beforeEach(async () => {
    await database.maintenance.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('reads nothing before a maintenance was ever set', async () => {
    expect(await new PrismaMaintenanceRepository(database).read()).toBeNull()
  })

  it('keeps the maintenance it saved last, in one row', async () => {
    const repository = new PrismaMaintenanceRepository(database)
    const later = new Date('2026-12-13T09:00:00Z')

    await repository.save({ startsAt: STARTS, expectedEnd: END, startTold: false, setAt: SET, emailChoice: null })
    await repository.save({ startsAt: STARTS, expectedEnd: null, startTold: false, setAt: later, emailChoice: null })

    expect(await repository.read()).toEqual({
      startsAt: STARTS,
      expectedEnd: null,
      startTold: false,
      setAt: later,
      emailChoice: null
    })
    expect(await database.maintenance.count()).toBe(1)
  })

  it('marks the start as told only for the maintenance of that setting', async () => {
    const repository = new PrismaMaintenanceRepository(database)
    await repository.save({ startsAt: STARTS, expectedEnd: END, startTold: false, setAt: SET, emailChoice: null })

    await repository.markStartTold(new Date('2026-01-01T00:00:00Z'))
    expect(await repository.read()).toMatchObject({ startTold: false })
    await repository.markStartTold(SET)
    expect(await repository.read()).toMatchObject({ startTold: true })
  })

  it('clears the maintenance of that setting once, and no other', async () => {
    const repository = new PrismaMaintenanceRepository(database)
    await repository.save({ startsAt: STARTS, expectedEnd: END, startTold: true, setAt: SET, emailChoice: null })

    expect(await repository.clear(new Date('2026-01-01T00:00:00Z'), STARTS)).toBe(false)
    expect(await repository.read()).not.toBeNull()
    expect(await repository.clear(SET, STARTS)).toBe(true)
    expect(await repository.read()).toBeNull()
    expect(await repository.clear(SET, STARTS)).toBe(false)
    expect(await database.maintenance.count()).toBe(1)
  })
})
