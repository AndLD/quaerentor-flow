import { jest } from '@jest/globals'
import { NotFoundException } from '@nestjs/common'
import { ADMIN_WAITING_PAGE_SIZE, PERMISSION } from '@quaerentor/contracts'
import { requiredOf } from '../../src/access/index.js'
import { AdminSignUpModule } from '../../src/admin-signup/admin-signup.module.js'
import { AdminSignUpController } from '../../src/admin-signup/interfaces/admin-signup.controller.js'
import { SIGN_UP_ADMIN, SIGN_UP_REFUSAL, SignUpAdmin } from '../../src/admin-signup/application/sign-up-admin.js'
import type { SignUpAdminStore, WaitingRecord } from '../../src/admin-signup/application/sign-up-admin-store.js'
import type { Sessions, SignUpGate } from '../../src/accounts/index.js'

type Gate = Record<'switches' | 'setSwitches', jest.Mock> & { approve: jest.Mock<(id: string) => Promise<boolean>> }
type SessionsDouble = { endAll: jest.Mock<Sessions['endAll']> }
const at = new Date('2026-12-22T09:00:00Z')
const GROUP = '00000000-0000-4000-8000-0000000000aa'
const ann: WaitingRecord = {
  id: 'a',
  email: 'ann@example.com',
  name: null,
  createdAt: new Date('2026-12-01T10:00:00Z')
}

function setUp(
  store: Partial<SignUpAdminStore> = {},
  approves = true
): { admin: SignUpAdmin; gate: Gate; sessions: SessionsDouble; waitingAsked: jest.Mock<SignUpAdminStore['waiting']> } {
  const switches = { open: true, waitingList: false, cap: null }
  const gate: Gate = {
    switches: jest.fn(() => Promise.resolve(switches)),
    setSwitches: jest.fn(() => Promise.resolve()),
    approve: jest.fn<(id: string) => Promise<boolean>>(() => Promise.resolve(approves))
  }
  const sessions: SessionsDouble = {
    endAll: jest.fn<Sessions['endAll']>(() => Promise.resolve({ ended: 0, unrevoked: 0 }))
  }
  const waiting = jest.fn<SignUpAdminStore['waiting']>(() => Promise.resolve([ann]))
  const full: SignUpAdminStore = {
    activeAccounts: () => Promise.resolve(7),
    waitingCount: () => Promise.resolve(1),
    waiting,
    confirmedWaitingCount: () => Promise.resolve(1),
    nextConfirmedWaiting: () => Promise.resolve([ann]),
    isWaiting: () => Promise.resolve(true),
    recordGroup: () => Promise.resolve(),
    groups: () => Promise.resolve([]),
    isRemovable: () => Promise.resolve(true),
    removeWaiting: () => Promise.resolve(true),
    ...store
  }
  const admin = new SignUpAdmin(gate as unknown as SignUpGate, full, sessions, { now: () => at }, () => GROUP)
  return { admin, gate, sessions, waitingAsked: waiting }
}

describe("the admin area's sign-up", () => {
  it('reads the switches with the active accounts and the people who wait, and sets them through the gate', async () => {
    const { admin, gate } = setUp()
    const settings = await admin.settings()
    expect(settings).toEqual({ switches: { open: true, waitingList: false, cap: null }, activeAccounts: 7, waiting: 1 })

    await admin.set({ open: false, waitingList: true, cap: 3 })
    expect(gate.setSwitches).toHaveBeenCalledWith({ open: false, waitingList: true, cap: 3 })
  })

  it('lists a page of the waiting with their time and the total', async () => {
    const { admin, waitingAsked } = setUp()
    expect(await admin.waiting()).toEqual({
      people: [{ id: 'a', email: 'ann@example.com', name: null, waitingSince: '2026-12-01T10:00:00.000Z' }],
      total: 1
    })
    expect(waitingAsked).toHaveBeenCalledWith(ADMIN_WAITING_PAGE_SIZE)
  })

  it('approves a person who waits and refuses one who does not', async () => {
    expect(await setUp().admin.approve('a')).toMatchObject({ total: 1 })
    expect(await setUp({}, false).admin.approve('a')).toBe(SIGN_UP_REFUSAL.NotWaiting)
  })

  it("ends a waiting person's sessions before it deletes their record, and touches nothing of one who does not wait", async () => {
    const removed = setUp()
    expect(await removed.admin.remove('a')).toMatchObject({ total: 1 })
    expect(removed.sessions.endAll).toHaveBeenCalledWith('a')

    const active = setUp({ isRemovable: () => Promise.resolve(false) })
    expect(await active.admin.remove('a')).toBe(SIGN_UP_REFUSAL.NotWaiting)
    expect(active.sessions.endAll).not.toHaveBeenCalled()

    // Approved between the check and the delete: the store deletes nothing
    const raced = setUp({ removeWaiting: () => Promise.resolve(false) })
    expect(await raced.admin.remove('a')).toBe(SIGN_UP_REFUSAL.NotWaiting)
  })

  describe('letting in the next people by a number (task 13.16)', () => {
    const bob: WaitingRecord = {
      id: 'b',
      email: 'bob@example.com',
      name: null,
      createdAt: new Date('2026-12-02T10:00:00Z')
    }
    const cy: WaitingRecord = { id: 'c', email: null, name: 'Cy', createdAt: new Date('2026-12-03T10:00:00Z') }

    it('previews the number: who is let in, and everyone when it is above those who can be', async () => {
      const asked = jest.fn<SignUpAdminStore['nextConfirmedWaiting']>(() => Promise.resolve([ann, bob]))
      const { admin } = setUp({
        confirmedWaitingCount: () => Promise.resolve(2),
        waitingCount: () => Promise.resolve(3),
        nextConfirmedWaiting: asked
      })
      expect(await admin.preview(2)).toMatchObject({ requested: 2, letIn: 2, everyone: false, passedOver: 1 })
      expect(asked).toHaveBeenLastCalledWith(2)
      const above = await admin.preview(50)
      expect(above).toMatchObject({ requested: 50, letIn: 2, everyone: true, passedOver: 1 })
      expect(above.people.map(({ id }) => id)).toEqual(['a', 'b'])
      expect(asked).toHaveBeenLastCalledWith(2)
    })

    it('shows at most a page of those it lets in, and still counts them all', async () => {
      const asked = jest.fn<SignUpAdminStore['nextConfirmedWaiting']>(() => Promise.resolve([ann]))
      const { admin } = setUp({ confirmedWaitingCount: () => Promise.resolve(500), nextConfirmedWaiting: asked })
      expect(await admin.preview(400)).toMatchObject({ letIn: 400, everyone: false })
      expect(asked).toHaveBeenCalledWith(ADMIN_WAITING_PAGE_SIZE)
    })

    it('approves each as the approval of one is, and keeps the group with those let in', async () => {
      const recordGroup = jest.fn<SignUpAdminStore['recordGroup']>(() => Promise.resolve())
      const { admin, gate } = setUp({ nextConfirmedWaiting: () => Promise.resolve([ann, bob]), recordGroup })
      const { result, groupId, admittedIds } = await admin.admit(2)
      expect(gate.approve.mock.calls).toEqual([['a'], ['b']])
      expect([groupId, admittedIds]).toEqual([GROUP, ['a', 'b']])
      expect(recordGroup).toHaveBeenCalledWith({ id: GROUP, at, requested: 2, members: ['a', 'b'] })
      expect(result).toMatchObject({ admitted: 2, failed: [], taken: 0 })
    })

    it('names a person whose approval fails, who stays on the list, and lets in the others', async () => {
      const recordGroup = jest.fn<SignUpAdminStore['recordGroup']>(() => Promise.resolve())
      const { admin, gate } = setUp({ nextConfirmedWaiting: () => Promise.resolve([ann, bob, cy]), recordGroup })
      gate.approve.mockImplementation((id: string) =>
        id === 'b' ? Promise.reject(new Error('db')) : Promise.resolve(true)
      )
      const { result, admittedIds } = await admin.admit(3)
      expect(admittedIds).toEqual(['a', 'c'])
      expect(result).toMatchObject({ admitted: 2, failed: [{ id: 'b', email: 'bob@example.com' }] })
      expect(recordGroup).toHaveBeenCalledWith(expect.objectContaining({ members: ['a', 'c'] }))
    })

    it('counts a person as let in when only the email failed after the approval was made', async () => {
      const { admin, gate } = setUp({
        nextConfirmedWaiting: () => Promise.resolve([ann]),
        isWaiting: () => Promise.resolve(false)
      })
      gate.approve.mockRejectedValue(new Error('queue'))
      expect((await admin.admit(1)).admittedIds).toEqual(['a'])
    })

    it('leaves out a person whom another admin let in between, and keeps no group when nobody was let in', async () => {
      const recordGroup = jest.fn<SignUpAdminStore['recordGroup']>(() => Promise.resolve())
      const { admin } = setUp({ recordGroup }, false)
      const { result, groupId } = await admin.admit(1)
      expect(result).toMatchObject({ admitted: 0, taken: 1, failed: [] })
      expect(groupId).toBeNull()
      expect(recordGroup).not.toHaveBeenCalled()
    })

    it('answers even when the group cannot be kept, so that the people let in are still audited', async () => {
      const { admin } = setUp({
        nextConfirmedWaiting: () => Promise.resolve([ann]),
        recordGroup: () => Promise.reject(new Error('down'))
      })
      expect((await admin.admit(1)).admittedIds).toEqual(['a'])
    })

    it('lists the groups with their day, size and what their people did', async () => {
      const { admin } = setUp({
        groups: () => Promise.resolve([{ id: GROUP, admittedAt: at, requested: 5, size: 4, firstPost: 3, realWork: 1 }])
      })
      expect(await admin.groups()).toEqual({
        groups: [
          { id: GROUP, admittedAt: '2026-12-22T09:00:00.000Z', requested: 5, size: 4, firstPost: 3, realWork: 1 }
        ]
      })
    })
  })

  it('builds the service from the gate, the database and the sessions', () => {
    const providers = Reflect.getMetadata('providers', AdminSignUpModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === SIGN_UP_ADMIN)
    expect(provider?.useFactory?.({}, {}, {}, { now: () => at })).toBeInstanceOf(SignUpAdmin)
  })

  it('names the permission of each route: either for the reads, approve for an approval, manage for the switches and the removal', () => {
    const permission = (name: keyof AdminSignUpController): readonly string[] =>
      requiredOf(AdminSignUpController, Reflect.get(AdminSignUpController.prototype, name))

    expect(permission('settings')).toEqual([PERMISSION.SignupManage, PERMISSION.WaitlistApprove])
    expect(permission('waiting')).toEqual([PERMISSION.SignupManage, PERMISSION.WaitlistApprove])
    expect(permission('set')).toEqual([PERMISSION.SignupManage])
    expect(permission('approve')).toEqual([PERMISSION.WaitlistApprove])
    expect(permission('preview')).toEqual([PERMISSION.WaitlistApprove])
    expect(permission('admit')).toEqual([PERMISSION.WaitlistApprove])
    expect(permission('groups')).toEqual([PERMISSION.SignupManage, PERMISSION.WaitlistApprove])
    expect(permission('remove')).toEqual([PERMISSION.SignupManage])
  })

  it('answers the preview, the groups and a number let in, and notes the people and their group for the audit log', async () => {
    const controller = new AdminSignUpController(setUp().admin)
    expect(await controller.preview({ count: 3 })).toMatchObject({ requested: 3, letIn: 1, everyone: true })
    expect(await controller.groups()).toEqual({ groups: [] })
    const noted: Record<string, unknown>[] = []
    const result = await controller.admit({ count: 1 }, (note) => noted.push(note))
    expect(result).toMatchObject({ admitted: 1 })
    expect(noted).toEqual([{ group: GROUP, admitted: ['a'] }])
  })

  it('answers the list of a change, and 404 for a person who does not wait or an id that cannot be one', async () => {
    const controller = new AdminSignUpController(setUp().admin)
    expect(await controller.settings()).toMatchObject({ activeAccounts: 7 })
    expect(await controller.set({ open: true, waitingList: false, cap: null })).toMatchObject({ waiting: 1 })
    expect(await controller.waiting()).toMatchObject({ total: 1 })
    const id = '00000000-0000-4000-8000-000000000001'
    expect(await controller.approve(id)).toMatchObject({ total: 1 })
    expect(await controller.remove(id)).toMatchObject({ total: 1 })

    const nobody = new AdminSignUpController(setUp({ isRemovable: () => Promise.resolve(false) }, false).admin)
    await expect(nobody.approve(id)).rejects.toBeInstanceOf(NotFoundException)
    await expect(nobody.remove(id)).rejects.toBeInstanceOf(NotFoundException)
    expect(() => nobody.approve('not-an-id')).toThrow(NotFoundException)
  })
})
