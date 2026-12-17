import { jest } from '@jest/globals'
import { ADMIN_WAITING_PAGE_SIZE } from '@quaerentor/contracts'
import { SIGN_UP_REFUSAL, SignUpAdmin } from '../../src/admin-signup/application/sign-up-admin.js'
import type { SignUpAdminStore, WaitingRecord } from '../../src/admin-signup/application/sign-up-admin-store.js'
import type { SignUpGate } from '../../src/accounts/index.js'

const ann: WaitingRecord = {
  id: 'a',
  email: 'ann@example.com',
  name: null,
  createdAt: new Date('2026-12-01T10:00:00Z')
}

function setUp(store: Partial<SignUpAdminStore> = {}, approves = true) {
  const switches = { open: true, waitingList: false, cap: null }
  const gate = {
    switches: jest.fn(() => Promise.resolve(switches)),
    setSwitches: jest.fn(() => Promise.resolve()),
    approve: jest.fn(() => Promise.resolve(approves))
  }
  const sessions = { endAll: jest.fn(() => Promise.resolve({ ended: 0, unrevoked: 0 })) }
  const full: SignUpAdminStore = {
    activeAccounts: () => Promise.resolve(7),
    waitingCount: () => Promise.resolve(1),
    waiting: jest.fn(() => Promise.resolve([ann])),
    isWaiting: () => Promise.resolve(true),
    removeWaiting: () => Promise.resolve(true),
    ...store
  }
  const admin = new SignUpAdmin(gate as unknown as SignUpGate, full, sessions)
  return { admin, gate, sessions, full }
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
    const { admin, full } = setUp()
    expect(await admin.waiting()).toEqual({
      people: [{ id: 'a', email: 'ann@example.com', name: null, waitingSince: '2026-12-01T10:00:00.000Z' }],
      total: 1
    })
    expect(full.waiting).toHaveBeenCalledWith(ADMIN_WAITING_PAGE_SIZE)
  })

  it('approves a person who waits and refuses one who does not', async () => {
    expect(await setUp().admin.approve('a')).toMatchObject({ total: 1 })
    expect(await setUp({}, false).admin.approve('a')).toBe(SIGN_UP_REFUSAL.NotWaiting)
  })

  it("ends a waiting person's sessions before it deletes their record, and touches nothing of one who does not wait", async () => {
    const removed = setUp()
    expect(await removed.admin.remove('a')).toMatchObject({ total: 1 })
    expect(removed.sessions.endAll).toHaveBeenCalledWith('a')

    const active = setUp({ isWaiting: () => Promise.resolve(false) })
    expect(await active.admin.remove('a')).toBe(SIGN_UP_REFUSAL.NotWaiting)
    expect(active.sessions.endAll).not.toHaveBeenCalled()

    // Approved between the check and the delete: the store deletes nothing
    const raced = setUp({ removeWaiting: () => Promise.resolve(false) })
    expect(await raced.admin.remove('a')).toBe(SIGN_UP_REFUSAL.NotWaiting)
  })
})
