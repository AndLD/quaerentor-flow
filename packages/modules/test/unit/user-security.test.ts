import { jest } from '@jest/globals'
import { ConflictException, NotFoundException } from '@nestjs/common'
import { AUDIT_ACTION, PERMISSION } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { requiredOf } from '../../src/access/index.js'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { IdentityUnavailable } from '../../src/accounts/index.js'
import type { AdminUserRecord } from '../../src/admin-users/application/user-admin-store.js'
import { USER_ADMIN_REFUSAL } from '../../src/admin-users/application/user-admin.js'
import { UserSecurity } from '../../src/admin-users/application/user-security.js'
import { UserSecurityController } from '../../src/admin-users/interfaces/user-security.controller.js'
import { tellingOf, TELL_TO } from '../../src/nest/index.js'
import { MemoryUserAdmin } from '../support/memory-user-admin.js'

const USER = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const NONE = '00000000-0000-4000-8000-000000009999'

function setUp(): {
  security: UserSecurity
  store: MemoryUserAdmin
  ended: string[]
  reset: string[]
  warned: string[]
  controller: UserSecurityController
  provider: { has: boolean; down: boolean; unrevoked: number }
} {
  const store = new MemoryUserAdmin()
  for (const id of [USER, OTHER]) {
    store.users.set(id, {
      id,
      email: null,
      name: null,
      access: 'active',
      plan: 'free',
      admin: false,
      tags: [],
      createdAt: new Date()
    })
  }
  const ended: string[] = []
  const reset: string[] = []
  const warned: string[] = []
  const provider = { has: true, down: false, unrevoked: 0 }
  const security = new UserSecurity(
    store,
    {
      endAll: (userId: string) => {
        ended.push(userId)
        return Promise.resolve({ ended: 1, unrevoked: provider.unrevoked })
      }
    },
    {
      resetAuthenticator: (subject: string) => {
        if (provider.down) return Promise.reject(new IdentityUnavailable('down'))
        reset.push(subject)
        return Promise.resolve(provider.has)
      }
    },
    { warn: (message: string) => warned.push(message) }
  )
  return { security, store, ended, reset, warned, controller: new UserSecurityController(security), provider }
}

describe('what an admin does to a user’s sign-in', () => {
  it('signs a user out everywhere, and warns of the tokens the provider did not take back', async () => {
    const { security, ended, warned, provider } = setUp()
    provider.unrevoked = 2

    expect((await security.signOutEverywhere(USER)).ok).toBe(true)

    expect(ended).toEqual([USER])
    expect(warned).toEqual(['The tokens of 2 ended sessions were not revoked'])
  })

  it('refuses a user who is not there', async () => {
    const { security, ended, reset } = setUp()

    expect(await security.signOutEverywhere(NONE)).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.NotFound })
    expect(await security.resetAuthenticator(NONE)).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.NotFound })
    expect([ended, reset]).toEqual([[], []])
  })

  it('resets the multi-factor sign-in at the provider by the user’s subject, and leaves their sessions', async () => {
    const { security, ended, reset, store } = setUp()

    expect(await security.resetAuthenticator(USER)).toEqual({ ok: true, value: true })

    expect(reset).toEqual([`subject-${USER}`])
    expect(store.authenticatorOff).toEqual(new Set([USER]))
    expect(ended).toEqual([])
  })

  it('refuses a user who holds a role, whose roles are taken first', async () => {
    const { security, store, reset } = setUp()
    store.users.set(USER, { ...(store.users.get(USER) as AdminUserRecord), admin: true })

    expect(await security.resetAuthenticator(USER)).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.IsAdmin })

    expect(reset).toEqual([])
    expect(store.authenticatorOff.size).toBe(0)
  })

  it('asks nothing of the provider for a user who only Google signs in or who never signed in', async () => {
    const { security, store, reset } = setUp()
    store.identities.set(USER, { subject: 'google-1', googleOnly: true })
    store.identities.set(OTHER, { subject: null, googleOnly: false })

    expect(await security.resetAuthenticator(USER)).toEqual({ ok: true, value: false })
    expect(await security.resetAuthenticator(OTHER)).toEqual({ ok: true, value: false })

    expect(reset).toEqual([])
  })

  it('refuses a person the provider does not know, and passes on a provider that does not answer', async () => {
    const { security, provider } = setUp()
    provider.has = false
    expect(await security.resetAuthenticator(USER)).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.NotFound })

    provider.down = true
    await expect(security.resetAuthenticator(USER)).rejects.toBeInstanceOf(IdentityUnavailable)
  })

  it('answers 404 for a user who is not there or an id that is none, 409 for a role holder, and 503 when the provider is down', async () => {
    const { controller, provider, store } = setUp()
    const changed = jest.fn()
    const noted = jest.fn()

    await expect(controller.signOut(NONE)).rejects.toBeInstanceOf(NotFoundException)
    expect(() => controller.signOut('not-an-id')).toThrow(NotFoundException)
    await expect(controller.resetAuthenticator(NONE, changed, noted)).rejects.toBeInstanceOf(NotFoundException)
    expect(await controller.signOut(USER)).toEqual({ signedOut: true })
    expect(await controller.resetAuthenticator(USER, changed, noted)).toEqual({ reset: true })
    expect([changed.mock.calls.length, noted.mock.calls]).toEqual([1, [[{ asked: true }]]])

    store.users.set(OTHER, { ...(store.users.get(OTHER) as AdminUserRecord), admin: true })
    await expect(controller.resetAuthenticator(OTHER, changed, noted)).rejects.toBeInstanceOf(ConflictException)
    provider.down = true
    const error = await Promise.resolve(controller.resetAuthenticator(USER, changed, noted)).catch(
      (caught: unknown) => caught
    )
    expect(error).toMatchObject({ status: 503 })
  })

  it('tells and logs a reset only when the provider was asked', async () => {
    const { controller, store } = setUp()
    store.identities.set(USER, { subject: null, googleOnly: false })
    const changed = jest.fn()
    const noted = jest.fn()

    expect(await controller.resetAuthenticator(USER, changed, noted)).toEqual({ reset: true })

    expect([changed, noted].map((call) => call.mock.calls.length)).toEqual([0, 0])
    const audit = auditedOf(Reflect.get(UserSecurityController.prototype, 'resetAuthenticator'))
    const call = { params: { userId: USER }, body: undefined, answer: undefined }
    expect(audit?.of({ ...call, note: {} })).toBeNull()
    expect(audit?.of({ ...call, note: { asked: true } })).toEqual({ type: 'user', id: USER })
  })

  it('writes the audit target of a sign-out by the id of its path', () => {
    const audit = auditedOf(Reflect.get(UserSecurityController.prototype, 'signOut'))
    const call = { params: { userId: USER }, body: undefined, answer: undefined, note: {} }

    expect(audit?.of(call)).toEqual({ type: 'user', id: USER })
    expect(audit?.of({ ...call, params: {} })).toEqual({ type: 'user', id: null })
    const reset = auditedOf(Reflect.get(UserSecurityController.prototype, 'resetAuthenticator'))
    expect(reset?.of({ ...call, params: {}, note: { asked: true } })).toEqual({ type: 'user', id: null })
  })

  it('needs users.security, is in the audit log and tells the user', () => {
    for (const handler of ['signOut', 'resetAuthenticator'] as const) {
      expect(requiredOf(UserSecurityController, Reflect.get(UserSecurityController.prototype, handler))).toEqual([
        PERMISSION.UsersSecurity
      ])
    }
    expect(auditedOf(Reflect.get(UserSecurityController.prototype, 'signOut'))?.action).toBe(AUDIT_ACTION.UserSignOut)
    expect(auditedOf(Reflect.get(UserSecurityController.prototype, 'resetAuthenticator'))?.action).toBe(
      AUDIT_ACTION.UserResetAuthenticator
    )
    expect(tellingOf(Reflect.get(UserSecurityController.prototype, 'signOut'))).toMatchObject({
      kind: NOTIFICATION_KIND.SignedOutEverywhere,
      to: TELL_TO.Subject
    })
    expect(tellingOf(Reflect.get(UserSecurityController.prototype, 'resetAuthenticator'))).toMatchObject({
      kind: NOTIFICATION_KIND.MfaDisabled,
      to: TELL_TO.Subject,
      onChange: true
    })
  })
})
