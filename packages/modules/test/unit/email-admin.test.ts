import { jest } from '@jest/globals'
import { NotFoundException } from '@nestjs/common'
import { AUDIT_ACTION, AUDIT_TARGET, PERMISSION } from '@quaerentor/contracts'
import { type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { requiredOf } from '../../src/access/interfaces/permitted.guard.js'
import { EmailAdminController } from '../../src/notifications/interfaces/email-admin.controller.js'
import { emailControls, RecordingSender } from '../support/notifications/memory-emails.js'

const failed = jest.fn()
const logger: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: failed }
const clock = { now: (): Date => new Date('2027-01-10T10:00:00Z') }

function setUp(delivers = true): { controller: EmailAdminController; controls: ReturnType<typeof emailControls> } {
  const controls = emailControls(logger, clock)
  const controller = new EmailAdminController(
    controls.counts,
    controls.switches,
    { reach: () => Promise.resolve(7) } as never,
    new RecordingSender(delivers)
  )
  return { controller, controls }
}

const handlerOf = (name: keyof EmailAdminController): object => Reflect.get(EmailAdminController.prototype, name)

describe('the admin routes of the emails (I-253)', () => {
  it('answer the count with whether the service sends emails', async () => {
    const { controller, controls } = setUp(false)
    await controls.countStore.add('2027-01-09', 'ses', 'run.failed', { sent: 2 })

    await expect(controller.count()).resolves.toMatchObject({
      provider: 'ses',
      emailsSent: false,
      months: [{ sent: 2 }]
    })
  })

  it('answer the kinds, switch a group and set the settings', async () => {
    const { controller } = setUp()

    expect((await controller.kinds()).groups.map(({ group, enabled }) => [group, enabled])).toEqual([
      ['everyone', false],
      ['one', true],
      ['always', null]
    ])
    await expect(controller.setSwitch('everyone', { enabled: true })).resolves.toEqual({
      group: 'everyone',
      enabled: true
    })
    await expect(controller.setSettings({ warnAt: 9, codesBySes: true })).resolves.toEqual({
      pricePer1000: 0.1,
      warnAt: 9,
      codesBySes: true
    })
    expect((await controller.kinds()).groups[0]?.enabled).toBe(true)
  })

  it('refuse a group that has no switch with not found', () => {
    const { controller } = setUp()

    expect(() => controller.setSwitch('always', { enabled: false })).toThrow(NotFoundException)
    expect(() => controller.setSwitch('nobody', { enabled: false })).toThrow(NotFoundException)
  })

  it('tell a form the box from the switch, the people, the month and the provider', async () => {
    const { controller, controls } = setUp()
    await controls.switches.set('everyone', true)
    await controls.counts.sent(NOTIFICATION_KIND.RunFailed)

    await expect(Promise.resolve(controller.sending())).resolves.toEqual({
      alsoByEmail: true,
      reach: 7,
      sentThisMonth: 1,
      provider: 'ses',
      confirmAbove: 100,
      emailsSent: true
    })
  })

  it('need the permission of each route, and audit each change with no more than the flag or the settings', () => {
    expect(requiredOf(EmailAdminController, handlerOf('count'))).toEqual([PERMISSION.EmailsView])
    expect(requiredOf(EmailAdminController, handlerOf('kinds'))).toEqual([PERMISSION.EmailsManage])
    expect(requiredOf(EmailAdminController, handlerOf('setSwitch'))).toEqual([PERMISSION.EmailsManage])
    expect(requiredOf(EmailAdminController, handlerOf('setSettings'))).toEqual([PERMISSION.EmailsManage])
    expect(requiredOf(EmailAdminController, handlerOf('sending'))).toEqual([
      PERMISSION.NoticesSend,
      PERMISSION.MaintenanceManage,
      PERMISSION.LegalManage
    ])
    expect(auditedOf(handlerOf('setSwitch'))?.action).toBe(AUDIT_ACTION.EmailSwitchSet)
    expect(
      auditedOf(handlerOf('setSwitch'))?.of({
        params: { group: 'one' },
        body: { enabled: false },
        answer: {},
        note: {}
      })
    ).toEqual({ type: AUDIT_TARGET.EmailSwitch, id: 'one', change: { enabled: false } })
    expect(auditedOf(handlerOf('setSwitch'))?.of({ params: {}, body: {}, answer: {}, note: {} })).toMatchObject({
      id: null
    })
    expect(auditedOf(handlerOf('setSettings'))?.action).toBe(AUDIT_ACTION.EmailSettingsSet)
    expect(auditedOf(handlerOf('setSettings'))?.of({ params: {}, body: { warnAt: 5 }, answer: {}, note: {} })).toEqual({
      type: AUDIT_TARGET.EmailSettings,
      id: null,
      change: { warnAt: 5 }
    })
  })
})
