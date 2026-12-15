import { randomBytes } from 'node:crypto'
import { ConfigurationError } from '@quaerentor/kernel'
import { SymmetricSecretCipher } from '../../secrets/index.js'
import type { Identity } from '../application/sessions.js'
import { CognitoAccountIdentities } from './cognito-account-identities.js'
import { CognitoOwnIdentity } from './cognito-own-identity.js'
import { CognitoIdentityProvider } from './cognito-identity-provider.js'
import { CognitoTokenVerifier } from './cognito-token-verifier.js'
import { NoIdentityProvider } from './no-identity.js'

export interface IdentityEnvironment {
  readonly COGNITO_USER_POOL_ID: string
  readonly COGNITO_CLIENT_ID: string
  readonly COGNITO_CLIENT_SECRET: string
  readonly COGNITO_ENDPOINT?: string | undefined
  readonly SESSIONS_KEY: string
}

/** The values that make a sign-in together. */
const NEEDED = ['COGNITO_USER_POOL_ID', 'COGNITO_CLIENT_ID', 'COGNITO_CLIENT_SECRET', 'SESSIONS_KEY'] as const

/** The identity of the environment: the user pool's, or one that signs no one in when nothing is set. Part of it set is a mistake. */
export function createIdentity(environment: IdentityEnvironment): Identity {
  const missing = NEEDED.filter((name) => environment[name] === '')
  if (missing.length === NEEDED.length) {
    const none = new NoIdentityProvider()
    return {
      provider: none,
      accounts: none,
      own: none,
      verifier: none,
      cipher: new SymmetricSecretCipher(randomBytes(32).toString('base64url'))
    }
  }
  if (missing.length > 0) {
    throw new ConfigurationError(missing.map((name) => `${name}: needed with the other values of the sign-in`))
  }
  const { COGNITO_ENDPOINT: endpoint } = environment
  const settings = {
    userPoolId: environment.COGNITO_USER_POOL_ID,
    clientId: environment.COGNITO_CLIENT_ID,
    clientSecret: environment.COGNITO_CLIENT_SECRET,
    ...(endpoint !== undefined && { endpoint })
  }
  const verifier = new CognitoTokenVerifier(settings)
  return {
    provider: new CognitoIdentityProvider(settings, verifier),
    accounts: new CognitoAccountIdentities(settings),
    own: new CognitoOwnIdentity(settings),
    verifier,
    cipher: new SymmetricSecretCipher(environment.SESSIONS_KEY)
  }
}
