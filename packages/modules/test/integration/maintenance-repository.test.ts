import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaMaintenanceRepository } from '../../src/site/infrastructure/prisma-maintenance-repository.js'
import { createTestDatabase } from './support/test-database.js'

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

  it('reads nothing before the mode was ever set', async () => {
    expect(await new PrismaMaintenanceRepository(database).read()).toBeNull()
  })

  it('keeps the mode it saved last, in one row', async () => {
    const repository = new PrismaMaintenanceRepository(database)
    const later = new Date('2026-12-12T10:00:00Z')

    await repository.save({ enabled: true, updatedAt: new Date('2026-12-12T09:00:00Z') })
    await repository.save({ enabled: false, updatedAt: later })

    expect(await repository.read()).toEqual({ enabled: false, updatedAt: later })
    expect(await database.maintenance.count()).toBe(1)
  })
})
