import type { AccessTokenVerifier, TokenVerdict } from '../application/access-token-verifier.js'
import type { AccountIdentities } from '../application/account-identities.js'
import { type IdentityProvider, IdentityUnavailable } from '../application/identity-provider.js'

const refuse = (): Promise<never> => Promise.reject(new IdentityUnavailable('no user pool is configured'))

/** The identity provider of an API with no user pool configured: no one signs in, and everything else is served. */
export class NoIdentityProvider implements IdentityProvider, AccountIdentities, AccessTokenVerifier {
  readonly signIn = refuse
  readonly refresh = refuse
  readonly revoke = refuse
  readonly signUp = refuse
  readonly confirmSignUp = refuse
  readonly resendConfirmation = refuse
  readonly forgotPassword = refuse
  readonly resetPassword = refuse
  readonly verify = (): Promise<TokenVerdict> => refuse()
}
