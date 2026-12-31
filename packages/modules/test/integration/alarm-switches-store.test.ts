import { randomUUID } from 'node:crypto'
import { PERMISSION } from '@quaerentor/contracts'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaAlarmSwitchStore } from '../../src/notifications/infrastructure/prisma-alarm-switch-store.js'
import { createTestDatabase } from './support/test-database.js'

describe('the switches of the alarm chat in the store (I-245)', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaAlarmSwitchStore
  const at = (minute: number): Date => new Date(Date.UTC(2027, 0, 8, 10, minute))
  const ann = randomUUID()

  beforeAll(async () => {
    const test = await createTestDatabase('alarm_switches')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaAlarmSwitchStore(database)
    await database.user.create({
      data: { id: ann, email: 'ann@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: at(0) }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('holds nothing at first, so that every kind is on', async () => {
    await expect(store.all()).resolves.toEqual([])
  })

  it('sets a kind and sets it again, keeping one row for it, with the admin and the time of the last change', async () => {
    const off = await store.set('runner_down', false, ann, at(1))
    expect(off).toEqual({ kind: 'runner_down', enabled: false, changedAt: at(1), changedBy: 'ann@example.com' })

    const on = await store.set('runner_down', true, ann, at(2))

    expect(on).toEqual({ kind: 'runner_down', enabled: true, changedAt: at(2), changedBy: 'ann@example.com' })
    await expect(store.all()).resolves.toEqual([on])
    await expect(store.off()).resolves.toEqual([])
    await store.set('disk_full', false, ann, at(2))
    await expect(store.off()).resolves.toEqual(['disk_full'])
    await store.set('disk_full', true, ann, at(2))
  })

  it('passes over a row of a kind that this version does not know, as when the service goes back to an earlier version', async () => {
    await database.alarmSwitch.create({ data: { kind: 'a_kind_of_the_future', enabled: false, changedAt: at(3) } })

    await expect(store.all()).resolves.toHaveLength(2)
    await expect(store.off()).resolves.toEqual([])
  })

  it('forgets who changed a kind when their account is erased, and keeps the switch', async () => {
    await store.set('disk_full', false, ann, at(4))

    await database.user.delete({ where: { id: ann } })

    const row = (await store.all()).find(({ kind }) => kind === 'disk_full')
    expect(row).toEqual({ kind: 'disk_full', enabled: false, changedAt: at(4), changedBy: null })
  })

  it('has put the permission alarms.manage in the super-admin role by the migration, next to the one before it', async () => {
    const role = await database.role.findUniqueOrThrow({ where: { id: SUPER_ADMIN_ROLE_ID } })

    expect(role.permissions).toContain(PERMISSION.AlarmsManage)
    expect(role.permissions[role.permissions.indexOf(PERMISSION.AlarmsManage) - 1]).toBe(PERMISSION.MaintenanceManage)
  })
})
