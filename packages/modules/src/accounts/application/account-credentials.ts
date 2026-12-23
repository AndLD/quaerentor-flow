import { NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import type { SignUpStatus } from '@quaerentor/contracts'
import type { EndedSessions, SessionEnding } from './access-tokens.js'
import type { AccountIdentities, NewAccount } from './account-identities.js'
import { IDENTITY_REFUSAL, IdentityRefused } from './identity-provider.js'
import type { LegalPages } from './legal-pages.js'
import type { SignUpGate } from './sign-up-gate.js'
import type { SignUpLimits } from './sign-up-limits.js'
import type { AccountsByEmail } from './server-admission.js'

/** The token of `AccountCredentials` among the providers. */
export const ACCOUNT_CREDENTIALS = Symbol('AccountCredentials')

/**
 * Making an account and mending its password (record 0005): the provider keeps the passwords, the codes and their limits, and the service
 * keeps no record of a person before their first sign-in. Throws an `IdentityRefused` or an `IdentityUnavailable`.
 */
export class AccountCredentials {
  constructor(
    private readonly identities: AccountIdentities,
    private readonly gate: Pick<SignUpGate, 'isOpen' | 'status'>,
    private readonly sessions: Pick<SessionEnding, 'endOfEmail'>,
    private readonly users: Pick<AccountsByEmail, 'findByEmail'>,
    private readonly notifier: Pick<Notifier, 'tell'>,
    private readonly legal: Pick<LegalPages, 'published' | 'recordSignUp'>,
    private readonly limits: Pick<SignUpLimits, 'allows'>
  ) {}

  /**
   * Whether a new person may sign up now, and whether they would wait for an approval. Not while the owner is not named: there are no
   * legal pages to accept then (task 14.5).
   */
  async signUpStatus(): Promise<SignUpStatus> {
    if (!this.legal.published) return { open: false, waitingList: false }
    return this.gate.status()
  }

  /**
   * Makes an account at the provider, unless the admins have closed the sign-up or the legal pages are not published; its record waits
   * for the first sign-in. The versions of the legal pages the person accepted are kept with their email. Past the limit of its own
   * (I-153) the request is refused as one of too many attempts, before the provider is asked; `address` is the request's network address.
   */
  async signUp(account: NewAccount, address: string | undefined): Promise<void> {
    if (!this.legal.published || !(await this.gate.isOpen())) throw new IdentityRefused(IDENTITY_REFUSAL.SignUpClosed)
    if (!(await this.limits.allows(address, account.email))) throw new IdentityRefused(IDENTITY_REFUSAL.TooManyAttempts)
    await this.identities.signUp(account)
    await this.legal.recordSignUp(account.email)
  }

  confirmSignUp(email: string, code: string): Promise<void> {
    return this.identities.confirmSignUp(email, code)
  }

  resendConfirmation(email: string): Promise<void> {
    return this.identities.resendConfirmation(email)
  }

  forgotPassword(email: string): Promise<void> {
    return this.identities.forgotPassword(email)
  }

  /**
   * Sets a new password by the code of the reset, and then ends every session of the account: whoever held one is out (task 12.17). The
   * account is told.
   */
  async resetPassword(email: string, code: string, password: string): Promise<EndedSessions> {
    // Read before the reset: a store that fails then leaves the code unused, and the person tries again
    const accounts = await this.users.findByEmail(email)
    await this.identities.resetPassword(email, code, password)
    const ended = await this.sessions.endOfEmail(email)
    for (const { id } of accounts) {
      await this.notifier.tell(id, { kind: NOTIFICATION_KIND.PasswordChanged })
    }
    return ended
  }
}
