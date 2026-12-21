import { ACCOUNT_ACCESS } from '@quaerentor/contracts'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { PrismaNoticeAudience } from '../../src/notifications/infrastructure/prisma-notice-audience.js'
import { createNotices } from '../../src/notifications/notifications.module.js'
import { createTestDatabase } from './support/test-database.js'

describe('the people a notice to every user reaches, in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  const id = (number: number): string => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
  const at = new Date(Date.UTC(2026, 11, 21, 10))

  beforeAll(async () => {
    const test = await createTestDatabase('notice_audience')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    const people = [
      [3, ACCOUNT_ACCESS.Active],
      [1, ACCOUNT_ACCESS.Active],
      [2, ACCOUNT_ACCESS.Waiting],
      [4, ACCOUNT_ACCESS.Blocked],
      [5, ACCOUNT_ACCESS.Active]
    ] as const
    for (const [number, access] of people)
      await database.user.create({
        data: { id: id(number), access, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: at }
      })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('counts and pages the active accounts alone, by their ids', async () => {
    const audience = new PrismaNoticeAudience(database)

    await expect(audience.count()).resolves.toBe(3)
    await expect(audience.idsAfter(undefined, 2)).resolves.toEqual([id(1), id(3)])
    await expect(audience.idsAfter(id(3), 2)).resolves.toEqual([id(5)])
    await expect(audience.idsAfter(id(5), 2)).resolves.toEqual([])
  })

  it('is made over a store, and tells the active accounts of it through the notifications', async () => {
    const told: string[] = []
    const notifications = {
      tell: (userId: string) => {
        told.push(userId)
        return Promise.resolve()
      }
    }
    const notices = createNotices(database, notifications as never)

    await expect(notices.reach()).resolves.toBe(3)
    await expect(notices.send('00000000-0000-4000-8000-0000000000aa', { uk: 'так', en: 'yes' })).resolves.toBe(3)
    expect(told.sort()).toEqual([id(1), id(3), id(5)])
  })
})
