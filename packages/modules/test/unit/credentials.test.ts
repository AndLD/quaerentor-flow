import type { User } from '../../src/accounts/index.js'
import { AccountCredentials } from '../../src/accounts/application/account-credentials.js'
import type { AccountIdentities, NewAccount } from '../../src/accounts/application/account-identities.js'
import {
  IDENTITY_REFUSAL,
  IdentityRefused,
  IdentityUnavailable
} from '../../src/accounts/application/identity-provider.js'
import { createIdentity } from '../../src/accounts/index.js'
import { CredentialsController } from '../../src/accounts/interfaces/credentials.controller.js'
import { NO_IDENTITY } from '../support/accounts/no-identity.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

/** The legal pages as a deployment with an owner has them: published, and keeping what is accepted nowhere. */
const REQUEST = { headers: {}, socket: {} }
const PUBLISHED = { published: true, recordSignUp: () => Promise.resolve() }
const NO_LIMIT = { allows: () => Promise.resolve(true) }

/** The calls the fake took, as lines; the next call fails with what the test sets. */
class FakeAccounts implements AccountIdentities {
  readonly taken: string[] = []
  failure: Error | null = null

  signUp({ email, password, language }: NewAccount): Promise<void> {
    return this.take('sign-up', email, password, language)
  }

  addPassword(): Promise<void> {
    return Promise.reject(new Error('The sign-up adds no password to an account'))
  }

  confirmSignUp(email: string, code: string): Promise<void> {
    return this.take('confirm', email, code)
  }

  resendConfirmation(email: string): Promise<void> {
    return this.take('resend', email)
  }

  forgotPassword(email: string): Promise<void> {
    return this.take('forgot', email)
  }

  resetPassword(email: string, code: string, password: string): Promise<void> {
    return this.take('reset', email, code, password)
  }

  private take(...call: string[]): Promise<void> {
    this.taken.push(call.join(' '))
    const failure = this.failure
    this.failure = null
    return failure === null ? Promise.resolve() : Promise.reject(failure)
  }
}

describe('the routes of the account and of its password', () => {
  const identities = new FakeAccounts()
  const controller = new CredentialsController(
    new AccountCredentials(
      identities,
      { isOpen: () => Promise.resolve(true), status: () => Promise.resolve({ open: true, waitingList: false }) },
      { endOfEmail: () => Promise.resolve({ ended: 0, unrevoked: 0 }) },
      { findByEmail: () => Promise.resolve([]) },
      new RecordingNotifier(),
      PUBLISHED,
      NO_LIMIT
    )
  )
  const email = 'ann@example.com'

  beforeEach(() => {
    identities.taken.length = 0
  })

  it('tell whether a new person may sign up', async () => {
    expect(await controller.signUpStatus()).toEqual({ open: true, waitingList: false })
  })

  it('answer each call as the contract says, and hand the provider what the person gave', async () => {
    expect(
      await controller.signUp({ email, password: 'secret-pass', language: 'en', acceptsTerms: true }, REQUEST)
    ).toEqual({
      sent: true
    })
    expect(await controller.confirmSignUp({ email, code: '123456' })).toEqual({ confirmed: true })
    expect(await controller.resendConfirmation({ email })).toEqual({ sent: true })
    expect(await controller.forgotPassword({ email })).toEqual({ sent: true })
    expect(await controller.resetPassword({ email, code: '123456', password: 'new-secret' })).toEqual({ changed: true })

    expect(identities.taken).toEqual([
      `sign-up ${email} secret-pass en`,
      `confirm ${email} 123456`,
      `resend ${email}`,
      `forgot ${email}`,
      `reset ${email} 123456 new-secret`
    ])
  })

  it.each([
    [IDENTITY_REFUSAL.EmailTaken, 409, 'email_taken'],
    [IDENTITY_REFUSAL.PasswordRefused, 422, 'password_refused'],
    [IDENTITY_REFUSAL.CodeRefused, 422, 'code_refused'],
    [IDENTITY_REFUSAL.TooManyAttempts, 429, 'too_many_attempts']
  ])('answer a refusal (%s) with %i and its code', async (reason, status, code) => {
    identities.failure = new IdentityRefused(reason)

    await expect(controller.forgotPassword({ email })).rejects.toMatchObject({ status, response: { code } })
  })

  it('answer 503 when the provider gives no answer', async () => {
    identities.failure = new IdentityUnavailable('a timeout')

    await expect(controller.resetPassword({ email, code: '123456', password: 'new-secret' })).rejects.toMatchObject({
      status: 503,
      response: { code: 'identity_unavailable' }
    })
  })
})

describe('the account flows of an API with no user pool', () => {
  it('end in no answer for every call', async () => {
    const { accounts } = createIdentity(NO_IDENTITY)

    for (const call of [
      accounts.signUp({ email: 'a@example.com', password: 'secret-pass', language: 'uk' }),
      accounts.confirmSignUp('a@example.com', '123456'),
      accounts.resendConfirmation('a@example.com'),
      accounts.forgotPassword('a@example.com'),
      accounts.resetPassword('a@example.com', '123456', 'secret-pass')
    ]) {
      await expect(call).rejects.toThrow(IdentityUnavailable)
    }
  })
})

describe('a new password by the code of the reset', () => {
  it('is told to the account, after its sessions are ended', async () => {
    const notifier = new RecordingNotifier()
    const credentials = new AccountCredentials(
      new FakeAccounts(),
      { isOpen: () => Promise.resolve(true), status: () => Promise.resolve({ open: true, waitingList: false }) },
      { endOfEmail: () => Promise.resolve({ ended: 1, unrevoked: 0 }) },
      { findByEmail: () => Promise.resolve([{ id: 'u1' } as User]) },
      notifier,
      PUBLISHED,
      NO_LIMIT
    )

    await credentials.resetPassword('ann@example.com', '123456', 'new-secret')

    expect(notifier.told).toEqual([{ userId: 'u1', kind: 'security.password_changed' }])
  })
})
