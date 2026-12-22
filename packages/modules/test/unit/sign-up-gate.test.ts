import { jest } from '@jest/globals'
import type { ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { AccountCredentials } from '../../src/accounts/application/account-credentials.js'
import type { AccountIdentities } from '../../src/accounts/application/account-identities.js'
import type { AccessTokenVerifier } from '../../src/accounts/application/access-token-verifier.js'
import type { IdentityProvider } from '../../src/accounts/application/identity-provider.js'
import type { UserRepository } from '../../src/accounts/application/user-repository.js'
import type { SessionRepository } from '../../src/accounts/application/session-repository.js'
import { Sessions } from '../../src/accounts/application/sessions.js'
import {
  type ApprovalNotice,
  type SignUpSettings,
  SignUpGate,
  SwitchesRefused,
  type WaitingAccounts
} from '../../src/accounts/application/sign-up-gate.js'
import { admissionOf, SIGN_UP_DEFAULTS, type SignUpSwitches } from '../../src/accounts/domain/sign-up.js'
import { USER_DEFAULTS, type User } from '../../src/accounts/domain/user.js'
import { LoggedApprovalNotice } from '../../src/accounts/infrastructure/logged-approval-notice.js'
import { DeletingAllowed, SignedIn, WaitingAllowed } from '../../src/accounts/interfaces/signed-in.guard.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

/** The legal pages as a deployment with an owner has them: published, and keeping what is accepted nowhere. */
const PUBLISHED = { published: true, recordSignUp: () => Promise.resolve() }
const NO_LIMIT = { allows: () => Promise.resolve(true) }

const ann: User = {
  id: 'u1',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  ...USER_DEFAULTS,
  eraseAt: null,
  access: 'waiting',
  createdAt: new Date(0)
}

const clock = { now: () => new Date('2026-12-15T10:00:00Z') }

class MemorySettings implements SignUpSettings {
  saved: SignUpSwitches | null = null
  switches(): Promise<SignUpSwitches> {
    return Promise.resolve(this.saved ?? SIGN_UP_DEFAULTS)
  }
  save(switches: SignUpSwitches): Promise<void> {
    this.saved = switches
    return Promise.resolve()
  }
}

describe('the gate of the sign-up', () => {
  // Each combination of the three switches, with the cap reached or not
  it.each([
    [{ open: false, waitingList: false, cap: null }, 0, null],
    [{ open: false, waitingList: true, cap: 5 }, 0, null],
    [{ open: false, waitingList: false, cap: 5 }, 9, null],
    [{ open: true, waitingList: false, cap: null }, 1_000, 'active'],
    [{ open: true, waitingList: true, cap: null }, 0, 'waiting'],
    [{ open: true, waitingList: true, cap: 5 }, 0, 'waiting'],
    [{ open: true, waitingList: false, cap: 5 }, 4, 'active'],
    [{ open: true, waitingList: false, cap: 5 }, 5, 'waiting'],
    [{ open: true, waitingList: false, cap: 0 }, 0, 'waiting']
  ] as const)('admits a new person by %j with %i active accounts as %s', (switches, active, access) => {
    expect(admissionOf(switches, active)).toBe(access)
  })

  it('is open to all before an admin sets anything', () => {
    expect(SIGN_UP_DEFAULTS).toEqual({ open: true, waitingList: false, cap: null })
  })

  // What the landing page's button follows: closed, waiting list (by the switch or by the cap) or open
  it.each([
    [{ open: false, waitingList: true, cap: 0 }, 5, { open: false, waitingList: false }],
    [{ open: true, waitingList: true, cap: null }, 0, { open: true, waitingList: true }],
    [{ open: true, waitingList: false, cap: 3 }, 3, { open: true, waitingList: true }],
    [{ open: true, waitingList: false, cap: 3 }, 2, { open: true, waitingList: false }],
    [{ open: true, waitingList: false, cap: null }, 99, { open: true, waitingList: false }]
  ] as const)('tells a visitor of %j with %i active accounts: %j', async (switches, active, status) => {
    const settings = new MemorySettings()
    await settings.save(switches)
    const gate = new SignUpGate(
      settings,
      {
        approve: () => Promise.resolve(null),
        waiting: () => Promise.resolve([]),
        activeCount: () => Promise.resolve(active)
      },
      { approved: jest.fn() } as unknown as ApprovalNotice,
      clock
    )

    expect(await gate.status()).toEqual(status)
  })

  it('keeps the switches an admin sets, and refuses a cap that is not a whole number of 0 or more', async () => {
    const settings = new MemorySettings()
    const gate = new SignUpGate(
      settings,
      { approve: jest.fn(), waiting: jest.fn(), activeCount: jest.fn() } as unknown as WaitingAccounts,
      { approved: jest.fn() } as unknown as ApprovalNotice,
      clock
    )

    await gate.setSwitches({ open: false, waitingList: true, cap: 10 })
    expect(await gate.switches()).toEqual({ open: false, waitingList: true, cap: 10 })
    expect(await gate.isOpen()).toBe(false)
    await expect(gate.setSwitches({ open: true, waitingList: false, cap: -1 })).rejects.toThrow(SwitchesRefused)
    await expect(gate.setSwitches({ open: true, waitingList: false, cap: 2.5 })).rejects.toThrow(SwitchesRefused)
  })

  it('approves a waiting person and tells them, and tells no one of a person who was not waiting', async () => {
    const approved = jest.fn<(user: User) => Promise<void>>(() => Promise.resolve())
    const approve = jest.fn((id: string) =>
      Promise.resolve(id === ann.id ? { ...ann, access: 'active' as const } : null)
    )
    const gate = new SignUpGate(
      new MemorySettings(),
      { approve, waiting: () => Promise.resolve([ann]), activeCount: () => Promise.resolve(0) },
      { approved },
      clock
    )

    expect(await gate.waiting()).toEqual([ann])
    expect(await gate.approve(ann.id)).toBe(true)
    expect(approved).toHaveBeenCalledWith(expect.objectContaining({ id: ann.id, access: 'active' }))
    expect(await gate.approve('someone')).toBe(false)
    expect(approved).toHaveBeenCalledTimes(1)
  })

  it('logs an approval by the id of the account, never its email', async () => {
    const log = jest.fn()
    await new LoggedApprovalNotice({ log }).approved(ann)
    expect(log.mock.calls[0]?.[0]).toContain('u1')
    expect(log.mock.calls[0]?.[0]).not.toContain('ann@example.com')
  })

  it('refuses a sign-up while the sign-up is closed, before the provider is asked', async () => {
    const signUp = jest.fn(() => Promise.resolve())
    const identities = { signUp } as unknown as AccountIdentities
    const closed = new AccountCredentials(
      identities,
      { isOpen: () => Promise.resolve(false), status: () => Promise.resolve({ open: false, waitingList: false }) },
      { endOfEmail: () => Promise.resolve({ ended: 0, unrevoked: 0 }) },
      { findByEmail: () => Promise.resolve([]) },
      new RecordingNotifier(),
      PUBLISHED,
      NO_LIMIT
    )

    await expect(
      closed.signUp({ email: 'a@example.com', password: 'p', language: 'en' }, undefined)
    ).rejects.toMatchObject({
      reason: 'sign_up_closed'
    })
    expect(signUp).not.toHaveBeenCalled()
    await new AccountCredentials(
      identities,
      { isOpen: () => Promise.resolve(true), status: () => Promise.resolve({ open: true, waitingList: false }) },
      { endOfEmail: () => Promise.resolve({ ended: 0, unrevoked: 0 }) },
      { findByEmail: () => Promise.resolve([]) },
      new RecordingNotifier(),
      PUBLISHED,
      NO_LIMIT
    ).signUp({ email: 'a@example.com', password: 'p', language: 'en' }, undefined)
    expect(signUp).toHaveBeenCalledTimes(1)
  })
})

describe('the first sign-in of a new person', () => {
  it('opens no session while the sign-up is closed', async () => {
    const identification = {
      tokens: { accessToken: 'a', refreshToken: 'r' },
      person: { subject: 's', email: 'ann@example.com', language: null }
    }
    const sessions = new Sessions(
      {
        provider: { signIn: () => Promise.resolve(identification) } as unknown as IdentityProvider,
        verifier: {} as AccessTokenVerifier,
        cipher: { encrypt: (value: string) => value, decrypt: (value: string) => value }
      },
      { ensure: () => Promise.resolve(null) } as unknown as UserRepository,
      {} as SessionRepository,
      clock
    )

    await expect(sessions.signIn('ann@example.com', 'p', undefined)).rejects.toMatchObject({ reason: 'sign_up_closed' })
  })

  it('opens no session for an account an admin blocked, and ends the tokens of the sign-in (task 13.3)', async () => {
    const revoked: string[] = []
    const sessions = new Sessions(
      {
        provider: {
          signIn: () =>
            Promise.resolve({
              tokens: { accessToken: 'a', refreshToken: 'r' },
              person: { subject: 's', email: 'ann@example.com', language: null }
            }),
          revoke: (token: string) => Promise.resolve(void revoked.push(token))
        } as unknown as IdentityProvider,
        verifier: {} as AccessTokenVerifier,
        cipher: { encrypt: (value: string) => value, decrypt: (value: string) => value }
      },
      {
        ensure: () => Promise.resolve({ ...ann, access: 'blocked' }),
        recordAuthenticator: () => Promise.resolve()
      } as unknown as UserRepository,
      {} as SessionRepository,
      clock
    )

    await expect(sessions.signIn('ann@example.com', 'p', undefined)).rejects.toMatchObject({
      reason: 'account_blocked'
    })
    expect(revoked).toEqual(['r'])
  })
})

describe('the guard of a waiting account', () => {
  class Routes {
    @WaitingAllowed()
    own(): void {
      return undefined
    }

    other(): void {
      return undefined
    }
  }

  const contextOf = (handler: () => void): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ headers: { cookie: 'session=s' } }) }),
      getHandler: () => handler,
      getClass: () => Routes
    }) as unknown as ExecutionContext

  const guardOf = (user: User): SignedIn =>
    new SignedIn({ userOf: () => Promise.resolve(user) } as unknown as Sessions, new Reflector())

  it('lets a waiting account read its own record only, and refuses it the rest with awaiting_approval', async () => {
    const handler = (name: 'own' | 'other'): (() => void) =>
      Object.getOwnPropertyDescriptor(Routes.prototype, name)?.value as () => void

    await expect(guardOf(ann).canActivate(contextOf(handler('own')))).resolves.toBe(true)
    await expect(guardOf(ann).canActivate(contextOf(handler('other')))).rejects.toMatchObject({
      status: 403,
      response: { code: 'awaiting_approval' }
    })
    await expect(guardOf({ ...ann, access: 'active' }).canActivate(contextOf(handler('other')))).resolves.toBe(true)
  })

  it('refuses a blocked account every route, its own record too, with account_blocked (task 13.3)', async () => {
    const blocked: User = { ...ann, access: 'blocked' }
    for (const name of ['own', 'other'] as const) {
      const handler = Object.getOwnPropertyDescriptor(Routes.prototype, name)?.value as () => void
      await expect(guardOf(blocked).canActivate(contextOf(handler))).rejects.toMatchObject({
        status: 403,
        response: { code: 'account_blocked' }
      })
    }
  })
})

describe('the guard of an account being deleted (task 12.18)', () => {
  class Routes {
    @DeletingAllowed()
    own(): void {
      return undefined
    }

    other(): void {
      return undefined
    }
  }

  const contextOf = (name: 'own' | 'other'): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ headers: { cookie: 'session=s' } }) }),
      getHandler: () => Object.getOwnPropertyDescriptor(Routes.prototype, name)?.value as () => void,
      getClass: () => Routes
    }) as unknown as ExecutionContext

  const guardOf = (user: User): SignedIn =>
    new SignedIn({ userOf: () => Promise.resolve(user) } as unknown as Sessions, new Reflector())
  const deleting: User = { ...ann, access: 'active', eraseAt: new Date('2027-01-14T10:00:00Z') }

  it('lets it through to the routes that allow it only, and refuses it the rest with account_deleting', async () => {
    await expect(guardOf(deleting).canActivate(contextOf('own'))).resolves.toBe(true)
    await expect(guardOf(deleting).canActivate(contextOf('other'))).rejects.toMatchObject({
      status: 403,
      response: { code: 'account_deleting' }
    })
    await expect(guardOf({ ...deleting, eraseAt: null }).canActivate(contextOf('other'))).resolves.toBe(true)
  })
})
