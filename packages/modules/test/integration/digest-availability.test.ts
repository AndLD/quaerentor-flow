import { SERVICE_BOT_CHECK } from '@quaerentor/contracts'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createChatRepository } from '../../src/service-bot/index.js'
import { PrismaDigestAvailability } from '../../src/test-mode/infrastructure/prisma-digest-availability.js'
import { createUser } from '../support/accounts/create-user.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const at = new Date('2026-12-12T10:00:00Z')
const later = new Date('2026-12-12T11:00:00Z')

describe('whether a user’s digest can go out', () => {
  let database: Database
  let drop: () => Promise<void>
  let availability: PrismaDigestAvailability

  beforeAll(async () => {
    const test = await createTestDatabase('digest_availability')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    availability = new PrismaDigestAvailability(database)
    await createUser(database, ANN, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('needs a joined chat, no closing by an admin, and a service bot that was not refused at its last look', async () => {
    expect(await availability.unavailable(ANN)).toBe(true)
    await createChatRepository(database).join({ userId: ANN, chatId: '424242', name: 'ann', joinedAt: at })
    expect(await availability.unavailable(ANN)).toBe(false)

    await database.testClosure.create({ data: { userId: ANN, closedAt: at } })
    expect(await availability.unavailable(ANN)).toBe(true)
    await database.testClosure.delete({ where: { userId: ANN } })

    await database.serviceCheck.create({
      data: { target: SERVICE_BOT_CHECK, okAt: at, badAt: later, reason: 'refused' }
    })
    expect(await availability.unavailable(ANN)).toBe(true)
    await database.serviceCheck.update({
      where: { target: SERVICE_BOT_CHECK },
      data: { okAt: new Date(later.getTime() + 1) }
    })
    expect(await availability.unavailable(ANN)).toBe(false)
  })
})
