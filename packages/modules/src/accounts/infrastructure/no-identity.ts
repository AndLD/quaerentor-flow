import type { AccessTokenVerifier, TokenVerdict } from '../application/access-token-verifier.js'
import type { AccountIdentities } from '../application/account-identities.js'
import { type IdentityProvider, IdentityUnavailable } from '../application/identity-provider.js'
import type { AdminIdentity } from '../application/admin-identity.js'
import type { OwnIdentity } from '../application/own-identity.js'

const refuse = (): Promise<never> => Promise.reject(new IdentityUnavailable('no user pool is configured'))

/** The identity provider of an API with no user pool configured: no one signs in, and everything else is served. */
export class NoIdentityProvider
  implements IdentityProvider, AccountIdentities, OwnIdentity, AdminIdentity, AccessTokenVerifier
{
  readonly signIn = refuse
  readonly answerSecondFactor = refuse
  readonly refresh = refuse
  readonly revoke = refuse
  readonly checkPassword = refuse
  readonly signUp = refuse
  readonly addPassword = refuse
  readonly confirmSignUp = refuse
  readonly resendConfirmation = refuse
  readonly forgotPassword = refuse
  readonly resetPassword = refuse
  readonly setLanguage = refuse
  readonly requestEmailChange = refuse
  readonly confirmEmailChange = refuse
  readonly changePassword = refuse
  readonly methodsOf = refuse
  readonly startAuthenticator = refuse
  readonly confirmAuthenticator = refuse
  readonly turnOffAuthenticator = refuse
  readonly deleteIdentity = refuse
  readonly resetAuthenticator = refuse
  readonly verify = (): Promise<TokenVerdict> => refuse()
}
