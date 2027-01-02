import { randomUUID } from 'node:crypto'
import { PERMISSION } from '@quaerentor/contracts'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { EmailLog } from '../../src/notifications/application/email-log.js'
import { EmailCounts } from '../../src/notifications/application/email-counts.js'
import { DEFAULT_EMAIL_SETTINGS, EmailSwitches } from '../../src/notifications/application/email-switches.js'
import { PrismaEmailCountStore } from '../../src/notifications/infrastructure/prisma-email-count-store.js'
import { PrismaEmailLogRepository } from '../../src/notifications/infrastructure/prisma-email-log-repository.js'
import { PrismaEmailSettingsStore } from '../../src/notifications/infrastructure/prisma-email-settings-store.js'
import { PrismaMaintenanceRepository } from '../../src/site/infrastructure/prisma-maintenance-repository.js'
import { PrismaLegalAdminStore } from '../../src/admin-legal/infrastructure/prisma-legal-admin-store.js'
import { createTestDatabase } from './support/test-database.js'

describe('the count and the settings of the emails in the store (I-253)', () => {
  let database: Database
  let drop: () => Promise<void>
  let counts: PrismaEmailCountStore
  let settings: PrismaEmailSettingsStore
  const ann = randomUUID()
  const clock = { now: () => new Date('2027-01-10T10:00:00Z') }

  beforeAll(async () => {
    const test = await createTestDatabase('email_counts')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    counts = new PrismaEmailCountStore(database)
    settings = new PrismaEmailSettingsStore(database)
    await database.user.create({
      data: { id: ann, email: 'ann@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: clock.now() }
    })
  })

  beforeEach(async () => {
    await database.emailCount.deleteMany()
    await database.emailSettings.deleteMany()
    await database.emailLog.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('gives the super-admin role the permission emails.manage by the migration, beside the one to view', async () => {
    const role = await database.role.findUniqueOrThrow({ where: { id: SUPER_ADMIN_ROLE_ID } })

    expect(role.permissions).toContain(PERMISSION.EmailsManage)
    expect(role.permissions.indexOf(PERMISSION.EmailsManage)).toBe(role.permissions.indexOf(PERMISSION.EmailsView) + 1)
  })

  it('holds the defaults with no row, and keeps what is not changed when one setting is', async () => {
    await expect(settings.read()).resolves.toEqual(DEFAULT_EMAIL_SETTINGS)
    expect(DEFAULT_EMAIL_SETTINGS).toEqual({
      everyoneOn: false,
      oneOn: true,
      pricePer1000E4: 1000,
      warnAt: 3000,
      codesBySes: false
    })

    await settings.update({ everyoneOn: true }, clock.now())
    await settings.update({ warnAt: 50 }, clock.now())

    await expect(settings.read()).resolves.toEqual({ ...DEFAULT_EMAIL_SETTINGS, everyoneOn: true, warnAt: 50 })
    expect(await database.emailSettings.count()).toBe(1)
  })

  it('adds to the row of a day, provider and kind, and makes one for each other', async () => {
    await counts.add('2027-01-10', 'ses', 'run.failed', { sent: 1 })
    await counts.add('2027-01-10', 'ses', 'run.failed', { sent: 1 })
    await counts.add('2027-01-10', 'ses', 'run.failed', { bounced: 1 })
    await counts.add('2027-01-10', 'ses', 'service.notice', { sent: 1 })
    await counts.add('2027-01-11', 'ses', 'run.failed', { sent: 1 })
    await counts.add('2027-01-11', 'postmark', 'run.failed', { sent: 1 })

    expect(await counts.since('2027-01-10')).toEqual([
      { day: '2027-01-10', provider: 'ses', kind: 'run.failed', sent: 2, bounced: 1, complained: 0 },
      { day: '2027-01-10', provider: 'ses', kind: 'service.notice', sent: 1, bounced: 0, complained: 0 },
      expect.objectContaining({ day: '2027-01-11', kind: 'run.failed' }),
      expect.objectContaining({ day: '2027-01-11', kind: 'run.failed' })
    ])
    expect(await counts.since('2027-01-11')).toHaveLength(2)
  })

  it('sums a provider between two days, the first included and the last not', async () => {
    await counts.add('2026-12-31', 'ses', 'a', { sent: 5 })
    await counts.add('2027-01-01', 'ses', 'a', { sent: 3 })
    await counts.add('2027-01-31', 'ses', 'b', { sent: 4 })
    await counts.add('2027-02-01', 'ses', 'a', { sent: 9 })
    await counts.add('2027-01-15', 'postmark', 'a', { sent: 100 })

    await expect(counts.sentBetween('ses', '2027-01-01', '2027-02-01')).resolves.toBe(7)
    await expect(counts.sentBetween('ses', '2027-03-01', '2027-04-01')).resolves.toBe(0)
  })

  it('keeps the count when the log is cleaned up and when the account is erased, since no person is in it', async () => {
    const switches = new EmailSwitches(settings, clock)
    const total = new EmailCounts(counts, switches, { tellAdmins: () => Promise.resolve() }, clock, console, 'ses')
    const log = new EmailLog(new PrismaEmailLogRepository(database), clock, randomUUID)
    await total.sent('run.failed')
    await log.record(ann, 'run.failed', 'm1')
    expect(await database.emailLog.count()).toBe(1)

    await database.emailLog.deleteMany()
    await database.user.delete({ where: { id: ann } })

    expect((await total.report(true)).months).toEqual([expect.objectContaining({ sent: 1, provider: 'ses' })])
    expect(JSON.stringify(await database.emailCount.findMany())).not.toContain('ann')
  })

  it('tells what a provider says of an email: known with its kind and day and whether it changed, or not known', async () => {
    const repository = new PrismaEmailLogRepository(database)
    const log = new EmailLog(repository, clock, randomUUID)
    await log.record(null, 'run.failed', 'm1')

    expect(await repository.settle('m1', 'delivered', null)).toEqual({
      known: true,
      template: 'run.failed',
      at: clock.now(),
      changed: true
    })
    expect(await repository.settle('m1', 'delivered', null)).toMatchObject({ known: true, changed: false })
    expect(await repository.settle('m1', 'bounced', 'Permanent')).toMatchObject({ known: true, changed: true })
    expect(await repository.settle('m1', 'bounced', 'Permanent')).toMatchObject({ known: true, changed: false })
    expect(await repository.settle('m1', 'complained', 'abuse')).toMatchObject({ known: true, changed: true })
    expect(await repository.settle('m1', 'bounced', 'again')).toMatchObject({ known: true, changed: false })
    expect(await repository.settle('nobody', 'delivered', null)).toEqual({ known: false })
    expect((await database.emailLog.findFirstOrThrow()).status).toBe('complained')
  })

  it('keeps the box of a form with the maintenance and with a legal version, and none once the maintenance ends', async () => {
    const maintenance = new PrismaMaintenanceRepository(database)
    const set = new Date('2027-01-10T09:00:00Z')
    await maintenance.save({
      startsAt: new Date('2027-01-11T10:00:00Z'),
      expectedEnd: null,
      startTold: false,
      setAt: set,
      emailChoice: true
    })
    expect(await maintenance.read()).toMatchObject({ emailChoice: true })
    await maintenance.clear(set, clock.now())
    expect(await maintenance.read()).toBeNull()
    expect((await database.maintenance.findUniqueOrThrow({ where: { id: 1 } })).emailChoice).toBeNull()

    await database.legalVersion.create({
      data: {
        id: randomUUID(),
        document: 'terms',
        version: '2027-01-20',
        texts: {},
        summaryUk: 'a',
        summaryEn: 'b',
        effectiveAt: new Date('2027-01-20T00:00:00Z'),
        publishedAt: clock.now()
      }
    })
    const legal = new PrismaLegalAdminStore(database)
    await expect(legal.emailChoiceOf('terms', '2027-01-20')).resolves.toBeNull()
    await legal.rememberEmailChoice('terms', '2027-01-20', false)
    await expect(legal.emailChoiceOf('terms', '2027-01-20')).resolves.toBe(false)
    await expect(legal.emailChoiceOf('terms', '1999-01-01')).resolves.toBeNull()
  })
})
