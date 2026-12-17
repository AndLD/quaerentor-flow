import { type AccessTokens, type EndedSessions, type SessionEnding, tokenOf } from './access-tokens.js'
import type { AccountIdentities } from './account-identities.js'
import type { Caller, Warnings } from './account-settings.js'
import { type Identification, IDENTITY_REFUSAL, IdentityRefused, type IdentityProvider } from './identity-provider.js'
import type { OwnIdentity } from './own-identity.js'
import type { OpenedSession, Sessions } from './sessions.js'
import type { UserRepository } from './user-repository.js'

/** The token of `AccountSecurity` among the providers. */
export const ACCOUNT_SECURITY = Symbol('AccountSecurity')

/** How a user signs in, as their security page shows it. */
export interface SecurityState {
  readonly password: boolean
  /** Whether this session may add a first password: the user has just signed in with Google again in it. */
  readonly passwordAllowed: boolean
  readonly google: { readonly available: boolean; readonly linked: boolean }
  readonly authenticator: boolean
}

/** The parts of the identity that the security of an account needs. */
export interface SecurityIdentity {
  readonly own: OwnIdentity
  readonly provider: Pick<IdentityProvider, 'checkPassword' | 'signIn'>
  readonly accounts: Pick<AccountIdentities, 'addPassword'>
  /** Whether the environment signs in with Google. */
  readonly google: boolean
}

/**
 * The ways a user signs in (task 12.17): the authenticator app, a password added to an account made with Google, and Google turned off. What
 * the session alone must not change asks for the password. Linking Google is the sign-in's own work (`GoogleSignIn`). Throws an
 * `IdentityRefused`, an `IdentityUnavailable` or a `SessionEnded`.
 */
export class AccountSecurity {
  constructor(
    private readonly users: Pick<UserRepository, 'change' | 'recordAuthenticator'>,
    private readonly sessions: AccessTokens &
      Pick<SessionEnding, 'endOthers'> &
      Pick<Sessions, 'isConfirmed' | 'open' | 'signOut'>,
    private readonly identity: SecurityIdentity,
    private readonly warnings: Warnings
  ) {}

  async read({ user, secret }: Caller): Promise<SecurityState> {
    const { password, google, authenticator } = await this.identity.own.methodsOf(await tokenOf(this.sessions, secret))
    await this.users.recordAuthenticator(user.id, authenticator)
    return {
      password,
      passwordAllowed: !password && (await this.sessions.isConfirmed(secret)),
      google: { available: this.identity.google, linked: google && !user.googleOff },
      authenticator
    }
  }

  /** The secret of a new authenticator app, for the account's password: whoever holds only the session must not lock its owner out. */
  async startAuthenticator(caller: Caller, password: string): Promise<string> {
    const token = await this.provenToken(caller, password)
    return this.identity.own.startAuthenticator(token)
  }

  async confirmAuthenticator({ user, secret }: Caller, code: string): Promise<void> {
    await this.identity.own.confirmAuthenticator(await tokenOf(this.sessions, secret), code)
    await this.users.recordAuthenticator(user.id, true)
  }

  async turnOffAuthenticator(caller: Caller, password: string): Promise<void> {
    await this.identity.own.turnOffAuthenticator(await this.provenToken(caller, password))
    await this.users.recordAuthenticator(caller.user.id, false)
  }

  /**
   * Adds a password to an account that only Google signs in, once its user has signed in with that Google account again in this session a few
   * minutes ago at most (I-46): whoever holds a stolen session must not make a way in that outlives it. The provider cannot give one to a Google user, so it makes a user of the same
   * email beside it, and the record points to that one from its first sign-in, made here. The Google user is then deleted, and the next
   * sign-in with Google is linked to the new one.
   *
   * A failure on the way locks no one out: before the record has moved, Google signs in as before and a retry with the same password goes
   * on; after it, the password signs in, and a sign-in with Google deletes what is left of the Google user first (`GoogleSignIn`).
   */
  async addPassword(
    { user, secret }: Caller,
    password: string,
    userAgent: string | undefined
  ): Promise<{ readonly opened: OpenedSession; readonly ended: EndedSessions }> {
    const token = await tokenOf(this.sessions, secret)
    if (user.email === null || (await this.identity.own.methodsOf(token)).password) {
      throw new IdentityRefused(IDENTITY_REFUSAL.PasswordExists)
    }
    if (!(await this.sessions.isConfirmed(secret))) {
      throw new IdentityRefused(IDENTITY_REFUSAL.GoogleConfirmationNeeded)
    }
    const account = { email: user.email, password, language: user.language }
    const opened = await this.sessions.open(await this.passwordIdentityOf(account, token), userAgent)
    if (opened.user.id !== user.id) {
      // The password is that of another account with the same email: nothing of this one changes
      await this.sessions.signOut(opened.secret)
      throw new IdentityRefused(IDENTITY_REFUSAL.PasswordExists)
    }
    await this.identity.own.deleteIdentity(token).catch((error: unknown) => {
      this.warnings.warn(`A Google user that a password replaced was not deleted at the provider: ${String(error)}`)
    })
    // After the deletion: the end of a session ends the access token that the deletion needs
    return { opened, ended: await this.sessions.endOthers(opened.secret, user.id) }
  }

  /**
   * Turns Google off for an account that has a password, and ends its other sessions, which Google may have opened. The link stays at the
   * provider until the account is deleted, since only an administrator's key could take it away: the service refuses the sign-in instead.
   */
  async unlinkGoogle({ user, secret }: Caller): Promise<EndedSessions> {
    const { password, google } = await this.identity.own.methodsOf(await tokenOf(this.sessions, secret))
    if (!password) throw new IdentityRefused(IDENTITY_REFUSAL.LastSignInMethod)
    if (!google || user.googleOff) return { ended: 0, unrevoked: 0 }
    await this.users.change(user.id, { googleOff: true })
    return this.sessions.endOthers(secret, user.id)
  }

  /** The person's sign-in with the password that is being added, made now or by an earlier try that did not end. */
  private async passwordIdentityOf(
    account: { readonly email: string; readonly password: string; readonly language: string },
    token: string
  ): Promise<Identification> {
    const isRefusal = (error: unknown, reason: string): boolean =>
      error instanceof IdentityRefused && error.reason === reason
    await this.identity.accounts.addPassword(account, token).catch((error: unknown) => {
      if (!isRefusal(error, IDENTITY_REFUSAL.EmailTaken)) throw error
    })
    return this.identity.provider.signIn(account.email, account.password).catch((error: unknown) => {
      throw isRefusal(error, IDENTITY_REFUSAL.Credentials)
        ? new IdentityRefused(IDENTITY_REFUSAL.PasswordExists)
        : error
    })
  }

  private async provenToken({ user, secret }: Caller, password: string): Promise<string> {
    const token = await tokenOf(this.sessions, secret)
    if (user.email === null || !(await this.identity.provider.checkPassword(user.email, password))) {
      throw new IdentityRefused(IDENTITY_REFUSAL.CurrentPasswordRefused)
    }
    return token
  }
}
