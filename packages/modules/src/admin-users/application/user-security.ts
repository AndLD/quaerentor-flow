import { failed, type Result, succeeded } from '@quaerentor/kernel'
import type { AdminIdentity, Sessions } from '../../accounts/index.js'
import { USER_ADMIN_REFUSAL, type UserAdminRefusal } from './user-admin.js'
import type { UserAdminStore } from './user-admin-store.js'

/** The token of `UserSecurity` among the providers. */
export const USER_SECURITY = Symbol('UserSecurity')

/** What the admin area does to a user's sign-in (task 13.11). Each route that calls it is guarded by `users.security`. */
export class UserSecurity {
  constructor(
    private readonly store: Pick<UserAdminStore, 'identityOf'>,
    private readonly sessions: Pick<Sessions, 'endAll'>,
    private readonly identity: AdminIdentity,
    private readonly warnings: { warn(message: string): void }
  ) {}

  /** Ends every session of the user, here and at the identity provider; one that ended already ends nothing twice, so a second call is safe. */
  async signOutEverywhere(userId: string): Promise<Result<void, UserAdminRefusal>> {
    if ((await this.store.identityOf(userId)) === null) return failed(USER_ADMIN_REFUSAL.NotFound)
    const { unrevoked } = await this.sessions.endAll(userId)
    if (unrevoked > 0) this.warnings.warn(`The tokens of ${String(unrevoked)} ended sessions were not revoked`)
    return succeeded(undefined)
  }

  /**
   * Turns off the multi-factor sign-in of the user at the identity provider, which is the only way back for a person who lost their phone
   * (Cognito has no recovery codes). Their sessions stay: it is the sign-in that changes, and the admin signs them out separately when they
   * want. Throws an `IdentityUnavailable` when the provider's administrator cannot be asked. An account that only Google signs in, or that
   * never signed in, has no authenticator app, so nothing is asked of the provider.
   */
  async resetAuthenticator(userId: string): Promise<Result<void, UserAdminRefusal>> {
    const found = await this.store.identityOf(userId)
    if (found === null) return failed(USER_ADMIN_REFUSAL.NotFound)
    if (found.subject !== null && !found.googleOnly && !(await this.identity.resetAuthenticator(found.subject))) {
      return failed(USER_ADMIN_REFUSAL.NotFound)
    }
    return succeeded(undefined)
  }
}
