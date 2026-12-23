import { randomUUID } from 'node:crypto'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import type { StoredNotification } from '../../src/notifications/application/notification-repository.js'
import { PrismaNotificationRepository } from '../../src/notifications/infrastructure/prisma-notification-repository.js'
import { createTestDatabase } from './support/test-database.js'

describe('the notifications in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let notifications: PrismaNotificationRepository
  const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 19, 10, minute))
  const ann = randomUUID()
  const bob = randomUUID()
  const of = (userId: string, minute: number, key: string): StoredNotification => ({
    id: randomUUID(),
    userId,
    kind: NOTIFICATION_KIND.RunFailed,
    params: { botName: 'News' },
    key,
    at: at(minute),
    readAt: null
  })

  beforeAll(async () => {
    const test = await createTestDatabase('notification_repository')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    notifications = new PrismaNotificationRepository(database)
    for (const id of [ann, bob]) {
      await database.user.create({ data: { id, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at(0) } })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('adds one of a key a user, pages the newest first, and marks read the user’s own alone', async () => {
    const first = of(ann, 1, 'a')
    const second = of(ann, 2, 'b')

    await expect(notifications.add([first, second, of(bob, 1, 'a')])).resolves.toHaveLength(3)
    await expect(notifications.add([of(ann, 3, 'a')])).resolves.toEqual([])

    await expect(notifications.page(ann, 1)).resolves.toEqual([second])
    await expect(notifications.page(ann, 5, { at: second.at, id: second.id })).resolves.toEqual([first])
    await expect(notifications.markRead(bob, first.id, at(5))).resolves.toBe(false)
    await expect(notifications.markRead(ann, first.id, at(5))).resolves.toBe(true)
    // Read again, it keeps the time it was first read
    await expect(notifications.markRead(ann, first.id, at(6))).resolves.toBe(true)
    await expect(notifications.page(ann, 5)).resolves.toMatchObject([{ readAt: null }, { readAt: at(5) }])
    await expect(notifications.unread(ann)).resolves.toBe(1)
    await notifications.markAllRead(ann, at(7))
    await expect(notifications.unread(ann)).resolves.toBe(0)
    await expect(notifications.unread(bob)).resolves.toBe(1)
  })

  it('records once what goes on, until it ends', async () => {
    await expect(notifications.beginAlarm('runner-down:web', at(1))).resolves.toBe(true)
    await expect(notifications.beginAlarm('runner-down:web', at(2))).resolves.toBe(false)
    await expect(notifications.endAlarm('runner-down:web')).resolves.toBe(true)
    await expect(notifications.endAlarm('runner-down:web')).resolves.toBe(false)
    await expect(notifications.beginAlarm('runner-down:web', at(3))).resolves.toBe(true)
  })

  it('keeps the end of an alarm in the bell beside the notice of its start, with the params it names', async () => {
    const started = { ...of(ann, 1, 'service-check:telegram-bot:start'), kind: NOTIFICATION_KIND.ServiceCheckFailed }
    const ended: StoredNotification = {
      ...of(ann, 2, 'service-check:telegram-bot:ended:end'),
      kind: NOTIFICATION_KIND.AlarmEnded,
      params: { of: NOTIFICATION_KIND.ServiceCheckFailed, name: 'Telegram bot' }
    }
    await database.notification.deleteMany()

    await notifications.add([started, ended])
    // The same end told again adds nothing
    await expect(notifications.add([{ ...ended, id: randomUUID() }])).resolves.toEqual([])

    await expect(notifications.page(ann, 5)).resolves.toEqual([ended, started])
    await expect(notifications.unread(ann)).resolves.toBe(2)
  })

  it('deletes the notifications older than an age, read or not', async () => {
    const [old, read, kept] = [of(ann, 1, 'old'), of(ann, 2, 'old-read'), of(ann, 4, 'kept')]
    await database.notification.deleteMany()
    await notifications.add([old, read, kept])
    await notifications.markRead(ann, read.id, at(5))

    await expect(notifications.deleteBefore(kept.at)).resolves.toBe(2)

    await expect(notifications.page(ann, 5)).resolves.toEqual([kept])
    await notifications.add([of(bob, 6, 'bobs')])
  })

  it('forgets a user’s notifications with the user', async () => {
    await database.user.delete({ where: { id: bob } })

    await expect(database.notification.count({ where: { userId: bob } })).resolves.toBe(0)
  })
})
