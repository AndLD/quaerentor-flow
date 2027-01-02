import { randomUUID } from 'node:crypto'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import type { StoredEmail } from '../../src/notifications/application/email-log.js'
import { PrismaEmailLogRepository } from '../../src/notifications/infrastructure/prisma-email-log-repository.js'
import { PrismaEmailRecipients } from '../../src/notifications/infrastructure/prisma-email-recipients.js'
import { createTestDatabase } from './support/test-database.js'

describe('the log of the emails and their recipients in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let log: PrismaEmailLogRepository
  const ann = randomUUID()
  const bob = randomUUID()
  const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 21, 10, minute))
  const email = (minute: number, rest: Partial<StoredEmail> = {}): StoredEmail => ({
    id: randomUUID(),
    userId: ann,
    template: 'run.failed',
    status: 'sent',
    messageId: `m${String(minute)}`,
    detail: null,
    at: at(minute),
    ...rest
  })

  beforeAll(async () => {
    const test = await createTestDatabase('email_log_repository')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    log = new PrismaEmailLogRepository(database)
    await database.user.create({
      data: { id: ann, email: 'ann@example.com', language: 'uk', timeZone: 'Europe/Kyiv', createdAt: at(0) }
    })
    await database.user.create({ data: { id: bob, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at(0) } })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('pages the newest first, by a status, and keeps a bounce that a delivery came after', async () => {
    const [first, second, third] = [email(1), email(2), email(3)]
    for (const each of [first, second, third]) await log.add(each)

    await expect(log.settle('m1', 'delivered', null)).resolves.toMatchObject({ known: true, changed: true })
    await expect(log.settle('m2', 'bounced', 'Permanent General')).resolves.toMatchObject({
      known: true,
      changed: true
    })
    await expect(log.settle('m2', 'delivered', null)).resolves.toMatchObject({ known: true, changed: false })
    await expect(log.settle('m3', 'complained', 'abuse')).resolves.toMatchObject({ known: true, changed: true })
    await expect(log.settle('m3', 'bounced', 'late')).resolves.toMatchObject({ known: true, changed: false })
    await expect(log.settle('unknown', 'bounced', null)).resolves.toEqual({ known: false })

    expect((await log.page(undefined, 10)).map(({ id }) => id)).toEqual([third.id, second.id, first.id])
    expect((await log.page(undefined, 1, { at: at(3), id: third.id })).map(({ id }) => id)).toEqual([second.id])
    expect(await log.page('bounced', 10)).toMatchObject([
      { id: second.id, status: 'bounced', detail: 'Permanent General' }
    ])
  })

  it('keeps the log of an erased account, with no user', async () => {
    const gone = randomUUID()
    await database.user.create({ data: { id: gone, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at(0) } })
    await log.add(email(9, { userId: gone }))

    await database.user.delete({ where: { id: gone } })

    expect(await log.page(undefined, 1)).toMatchObject([{ userId: null, template: 'run.failed' }])
  })

  it('gives the address and the language of a user, and none for a user with no address or none at all', async () => {
    const recipients = new PrismaEmailRecipients(database)

    await expect(recipients.find(ann)).resolves.toEqual({ email: 'ann@example.com', language: 'uk' })
    await expect(recipients.find(bob)).resolves.toBeNull()
    await expect(recipients.find(randomUUID())).resolves.toBeNull()
  })
})
