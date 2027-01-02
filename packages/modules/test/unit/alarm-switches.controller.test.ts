import { NotFoundException } from '@nestjs/common'
import { ALARM_KINDS, ALARM_KINDS_OFF_AT_FIRST, alarmKindOf, AUDIT_ACTION, PERMISSION } from '@quaerentor/contracts'
import { type AuditedCall, auditedOf, requiredOf } from '../../src/access/index.js'
import { AlarmSwitches } from '../../src/notifications/application/alarm-switches.js'
import {
  AdminAlarmSwitchesController,
  AlarmSwitchesOffController
} from '../../src/notifications/interfaces/alarm-switches.controller.js'
import type { User } from '../../src/accounts/index.js'
import { createAlarmSwitches } from '../../src/notifications/notifications.module.js'
import type { Database } from '../../src/database/index.js'

const ADMIN = { id: '00000000-0000-4000-8000-0000000000a1' } as User
const NOW = new Date('2027-01-08T10:00:00.000Z')
const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

/** The switches over a store of rows in memory, shaped as the database answers. */
function switches(): { switches: AlarmSwitches; rows: Map<string, { kind: string; enabled: boolean }> } {
  const rows = new Map<string, { kind: string; enabled: boolean }>()
  const database = {
    alarmSwitch: {
      findMany: ({ where }: { where?: { enabled: false } }) =>
        Promise.resolve(
          [...rows.values()]
            .filter((row) => where === undefined || !row.enabled)
            .map((row) => ({ ...row, changedAt: NOW, user: { email: 'ann@example.com' } }))
        ),
      upsert: ({ create, update }: { create: { kind: string; enabled: boolean }; update: { enabled: boolean } }) => {
        const row = { kind: create.kind, enabled: update.enabled }
        rows.set(create.kind, row)
        return Promise.resolve({ ...row, changedAt: NOW, user: { email: 'ann@example.com' } })
      }
    }
  } as unknown as Database
  return { switches: createAlarmSwitches(database, { now: () => NOW }, quiet), rows }
}

describe('the switches of the alarm chat, as the API`s routes (I-245)', () => {
  it('names alarms.manage for each route of the admin area, and no permission for the open one', () => {
    for (const name of ['list', 'set'] as const) {
      expect(
        requiredOf(AdminAlarmSwitchesController, Reflect.get(AdminAlarmSwitchesController.prototype, name))
      ).toEqual([PERMISSION.AlarmsManage])
    }
    expect(requiredOf(AlarmSwitchesOffController, Reflect.get(AlarmSwitchesOffController.prototype, 'off'))).toEqual([])
  })

  it('lists every kind, switches one, and tells the open route the names that are off, in the order of the list', async () => {
    const { switches: all } = switches()
    const admin = new AdminAlarmSwitchesController(all)
    const open = new AlarmSwitchesOffController(all)

    expect((await admin.list()).switches).toHaveLength(ALARM_KINDS.length)
    await expect(open.off()).resolves.toEqual({ off: ALARM_KINDS_OFF_AT_FIRST })
    await expect(admin.set('runner_down', { enabled: false }, ADMIN)).resolves.toMatchObject({
      kind: 'runner_down',
      enabled: false,
      changedBy: 'ann@example.com'
    })
    await admin.set('waitlist_joined', { enabled: false }, ADMIN)

    await expect(open.off()).resolves.toEqual({ off: ['waitlist_joined', 'runner_down', ...ALARM_KINDS_OFF_AT_FIRST] })
  })

  it('refuses a name that is not on the list with 404', () => {
    const admin = new AdminAlarmSwitchesController(switches().switches)

    expect(() => admin.set('runner.down', { enabled: false }, ADMIN)).toThrow(NotFoundException)
    expect(() => admin.set('', { enabled: false }, ADMIN)).toThrow(NotFoundException)
  })

  it('audits a change by the kind and the flag', () => {
    const audit = auditedOf(Reflect.get(AdminAlarmSwitchesController.prototype, 'set'))

    expect(audit?.action).toBe(AUDIT_ACTION.AlarmSwitchSet)
    expect(audit?.of({ params: { kind: 'disk_full' }, body: { enabled: false } } as unknown as AuditedCall)).toEqual({
      type: 'alarm_switch',
      id: 'disk_full',
      change: { enabled: false }
    })
    expect(audit?.of({ params: {}, body: { enabled: true } } as unknown as AuditedCall)).toMatchObject({ id: null })
  })

  it('knows the entry of every kind of the list, and refuses one that it does not', () => {
    expect(alarmKindOf('disk_full').sender).toBe('server')
    expect(() => alarmKindOf('nope' as never)).toThrow('No kind of alarm is named nope')
  })
})
