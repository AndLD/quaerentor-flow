import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaTestModeRepository } from '../../src/test-mode/infrastructure/prisma-test-mode-repository.js'
import { createServiceKeyRoom } from '../../src/service-keys/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const at = new Date('2026-12-12T10:00:00Z')

describe('the store of the test mode', () => {
  let database: Database
  let drop: () => Promise<void>
  let repository: PrismaTestModeRepository

  beforeAll(async () => {
    const test = await createTestDatabase('test_mode')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    repository = new PrismaTestModeRepository(database)
    await createUser(database, ANN, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps what a user answered, the newest answer in place of the earlier, and nothing before that', async () => {
    expect(await repository.residenceOf(ANN)).toBeNull()
    await repository.saveResidence(ANN, false, at)
    await repository.saveResidence(ANN, true, at)
    expect(await repository.residenceOf(ANN)).toBe(true)
  })

  it('knows who waits to be told', async () => {
    expect(await repository.isWaiting(ANN)).toBe(false)
    await database.testWait.create({ data: { userId: ANN, askedAt: at } })
    expect(await repository.isWaiting(ANN)).toBe(true)
  })

  it('has no key with room where the service has no key, and one where it has', async () => {
    const room = createServiceKeyRoom(database, { now: () => at })

    expect(await room.hasRoom('gemini')).toBe(false)
    await database.serviceKey.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000e1',
        provider: 'gemini',
        label: 'one',
        record: 'sealed',
        hint: '…1234',
        fingerprint: 'f',
        keyId: 'k',
        cap: 10,
        createdAt: at
      }
    })
    expect(await room.hasRoom('gemini')).toBe(true)
  })
})
