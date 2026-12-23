import { jest } from '@jest/globals'
import { ConflictException, NotFoundException } from '@nestjs/common'
import { API_ERROR_CODE, AUDIT_ACTION, PERMISSION } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { IdentityUnavailable } from '../../src/accounts/index.js'
import { requiredOf } from '../../src/access/index.js'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import {
  PENDING_DELETIONS,
  PendingDeletions,
  type PendingDeletionRecord,
  type PendingDeletionStore
} from '../../src/admin-users/application/pending-deletions.js'
import { PendingDeletionsController } from '../../src/admin-users/interfaces/pending-deletions.controller.js'
import { AdminUsersModule } from '../../src/admin-users/admin-users.module.js'
import { USER_SECURITY, UserSecurity } from '../../src/admin-users/application/user-security.js'
import { TELL_TO, tellingOf } from '../../src/nest/index.js'

const idOf = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const recordOf = (n: number, rest: Partial<PendingDeletionRecord> = {}): PendingDeletionRecord => ({
  userId: idOf(n),
  email: `user${String(n)}@example.com`,
  name: null,
  requestedAt: new Date('2026-12-01T10:00:00Z'),
  eraseAt: new Date(`2026-12-${String(30 + n - 1).padStart(2, '0')}T10:00:00Z`),
  admin: false,
  ...rest
})

function setUp(records: PendingDeletionRecord[]): {
  deletions: PendingDeletions
  controller: PendingDeletionsController
  cancelled: string[]
  erased: string[]
  waiting: Map<string, PendingDeletionRecord>
  pool: { down: boolean }
} {
  const pool = { down: false }
  const waiting = new Map(records.map((record) => [record.userId, record]))
  const store: PendingDeletionStore = {
    list: () => Promise.resolve([...waiting.values()]),
    find: (userId) => Promise.resolve(waiting.get(userId) ?? null)
  }
  const cancelled: string[] = []
  const erased: string[] = []
  const deletions = new PendingDeletions(
    store,
    {
      cancel: (userId: string) => {
        cancelled.push(userId)
        return Promise.resolve(waiting.delete(userId))
      }
    },
    {
      eraseNow: (userId: string) => {
        if (pool.down) return Promise.reject(new IdentityUnavailable('down'))
        erased.push(userId)
        return Promise.resolve(waiting.delete(userId))
      }
    }
  )
  return { deletions, controller: new PendingDeletionsController(deletions), cancelled, erased, waiting, pool }
}

describe('the pending deletions of the admin area', () => {
  it('is made over the stores by the providers of the module', () => {
    const providers = Reflect.getMetadata('providers', AdminUsersModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const made = (token: unknown, ...services: unknown[]): unknown =>
      providers.find((each) => each.provide === token)?.useFactory?.(...services)

    expect(made(PENDING_DELETIONS, {}, {}, {})).toBeInstanceOf(PendingDeletions)
    expect(made(USER_SECURITY, {}, {}, { admin: {} })).toBeInstanceOf(UserSecurity)
  })

  it('says not found when the erasure finds nothing to erase', async () => {
    const { waiting } = setUp([recordOf(1)])
    const sneaky = new PendingDeletions(
      { list: () => Promise.resolve([...waiting.values()]), find: () => Promise.resolve(recordOf(1)) },
      { cancel: () => Promise.resolve(false) },
      { eraseNow: () => Promise.resolve(false) }
    )

    expect(await sneaky.eraseNow(idOf(1))).toEqual({ ok: false, error: 'not-found' })
  })

  it('writes the audit target of each action by the id of its path', () => {
    const call = { params: { userId: idOf(1) }, body: undefined, answer: undefined, note: {} }
    const empty = { ...call, params: {} }
    for (const handler of ['erase', 'cancel'] as const) {
      const audit = auditedOf(Reflect.get(PendingDeletionsController.prototype, handler))
      expect(audit?.of(call)).toEqual({ type: 'user', id: idOf(1) })
      expect(audit?.of(empty)).toEqual({ type: 'user', id: null })
    }
  })

  it('lists the deletions that wait with their users and their times', async () => {
    const { deletions } = setUp([recordOf(1), recordOf(2, { email: null, name: 'Ann' })])

    expect(await deletions.list()).toEqual([
      {
        userId: idOf(1),
        email: 'user1@example.com',
        name: null,
        requestedAt: '2026-12-01T10:00:00.000Z',
        eraseAt: '2026-12-30T10:00:00.000Z',
        admin: false
      },
      expect.objectContaining({ userId: idOf(2), email: null, name: 'Ann' })
    ])
  })

  it('erases an account now, and says so for an account that has no deletion', async () => {
    const { deletions, erased } = setUp([recordOf(1)])

    expect((await deletions.eraseNow(idOf(1))).ok).toBe(true)
    expect(await deletions.eraseNow(idOf(1))).toEqual({ ok: false, error: 'not-found' })

    expect(erased).toEqual([idOf(1)])
  })

  it('does not erase an account that holds a role, the last super-admin’s included', async () => {
    const { deletions, erased } = setUp([recordOf(1, { admin: true })])

    expect(await deletions.eraseNow(idOf(1))).toEqual({ ok: false, error: 'is-admin' })

    expect(erased).toEqual([])
  })

  it('cancels a deletion, also of an account that holds a role, and is told when there is none', async () => {
    const { deletions, cancelled } = setUp([recordOf(1, { admin: true })])

    expect((await deletions.cancel(idOf(1))).ok).toBe(true)
    expect(await deletions.cancel(idOf(1))).toEqual({ ok: false, error: 'not-found' })

    expect(cancelled).toEqual([idOf(1), idOf(1)])
  })

  it('answers 409 user_is_admin, 404 for a deletion that is not there and for an id that is none', async () => {
    const { controller } = setUp([recordOf(1, { admin: true }), recordOf(2)])

    const refused = await Promise.resolve(controller.erase(idOf(1), jest.fn())).catch((caught: unknown) => caught)
    expect(refused).toBeInstanceOf(ConflictException)
    expect((refused as ConflictException).getResponse()).toMatchObject({ code: API_ERROR_CODE.UserIsAdmin })
    await expect(controller.erase(idOf(9), jest.fn())).rejects.toBeInstanceOf(NotFoundException)
    expect(() => controller.cancel('not-an-id')).toThrow(NotFoundException)
    expect(await controller.erase(idOf(2), jest.fn())).toEqual({ erased: true })
    expect((await controller.list()).deletions.map(({ userId }) => userId)).toEqual([idOf(1)])
    expect(await controller.cancel(idOf(1))).toEqual({ cancelled: true })
  })

  it('keeps in the log who began an erasure that the pool did not answer, which the next pass finishes', async () => {
    const { controller, pool } = setUp([recordOf(1)])
    const refused = jest.fn()
    pool.down = true

    const error = await Promise.resolve(controller.erase(idOf(1), refused)).catch((caught: unknown) => caught)

    expect(error).toMatchObject({ status: 503 })
    expect(refused).toHaveBeenCalledWith({ type: 'user', id: idOf(1) })
  })

  it('needs users.deletion, is in the audit log, and tells a user whose deletion was cancelled', () => {
    for (const handler of ['list', 'erase', 'cancel'] as const) {
      expect(
        requiredOf(PendingDeletionsController, Reflect.get(PendingDeletionsController.prototype, handler))
      ).toEqual([PERMISSION.UsersDeletion])
    }
    expect(auditedOf(Reflect.get(PendingDeletionsController.prototype, 'erase'))?.action).toBe(
      AUDIT_ACTION.DeletionEraseNow
    )
    expect(auditedOf(Reflect.get(PendingDeletionsController.prototype, 'cancel'))?.action).toBe(
      AUDIT_ACTION.DeletionCancel
    )
    expect(tellingOf(Reflect.get(PendingDeletionsController.prototype, 'cancel'))).toMatchObject({
      kind: NOTIFICATION_KIND.DeletionCancelled,
      to: TELL_TO.Subject
    })
    expect(tellingOf(Reflect.get(PendingDeletionsController.prototype, 'erase'))).toBeUndefined()
  })
})
