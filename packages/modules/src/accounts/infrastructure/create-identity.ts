import { createHmac, hkdfSync, randomBytes } from 'node:crypto'
import { ConfigurationError } from '@quaerentor/kernel'
import { SymmetricSecretCipher } from '../../secrets/index.js'
import type { Identity } from '../application/sessions.js'
import { CognitoHostedSignIn } from './cognito-hosted-sign-in.js'
import { CognitoAdminIdentity } from './cognito-admin-identity.js'
import { CognitoAccountIdentities } from './cognito-account-identities.js'
import { CognitoOwnIdentity } from './cognito-own-identity.js'
import { CognitoIdentityProvider } from './cognito-identity-provider.js'
import { CognitoTokenVerifier } from './cognito-token-verifier.js'
import { NoIdentityProvider } from './no-identity.js'

export interface IdentityEnvironment {
  readonly COGNITO_USER_POOL_ID: string
  readonly COGNITO_CLIENT_ID: string
  readonly COGNITO_CLIENT_SECRET: string
  readonly COGNITO_ADMIN_ACCESS_KEY_ID?: string | undefined
  readonly COGNITO_ADMIN_SECRET_ACCESS_KEY?: string | undefined
  readonly COGNITO_ENDPOINT?: string | undefined
  readonly COGNITO_DOMAIN?: string | undefined
  readonly SITE_URL?: string | undefined
  readonly SESSIONS_KEY: string
}

/** The values that make a sign-in together. */
const NEEDED = ['COGNITO_USER_POOL_ID', 'COGNITO_CLIENT_ID', 'COGNITO_CLIENT_SECRET', 'SESSIONS_KEY'] as const

/** The key of the pool's administrator is set with both of its values, or with neither. */
function adminKeyProblems({
  COGNITO_ADMIN_ACCESS_KEY_ID: id = '',
  COGNITO_ADMIN_SECRET_ACCESS_KEY: secret = ''
}: IdentityEnvironment): string[] {
  if (id !== '' && secret === '') return ['COGNITO_ADMIN_SECRET_ACCESS_KEY: needed with COGNITO_ADMIN_ACCESS_KEY_ID']
  if (id === '' && secret !== '') return ['COGNITO_ADMIN_ACCESS_KEY_ID: needed with COGNITO_ADMIN_SECRET_ACCESS_KEY']
  return []
}

/** The sign-in with Google is on with both of its values, and off with neither. */
function federationProblems({ COGNITO_DOMAIN: domain, SITE_URL: site }: IdentityEnvironment): string[] {
  if (domain !== undefined && site === undefined) return ['SITE_URL: needed with COGNITO_DOMAIN']
  if (domain === undefined && site !== undefined) return ['COGNITO_DOMAIN: needed with SITE_URL']
  return []
}

/** What the key of the addresses' hashes is derived for, so that it is used for nothing else. */
const ADDRESS_KEY_PURPOSE = 'quaerentor:test-run-address'

function addressHasher(sessionsKey: string): (address: string) => string {
  const key = Buffer.from(hkdfSync('sha256', Buffer.from(sessionsKey, 'base64url'), '', ADDRESS_KEY_PURPOSE, 32))
  return (address) => createHmac('sha256', key).update(address).digest('base64url')
}

/** The identity of the environment: the user pool's, or one that signs no one in when nothing is set. Part of it set is a mistake. */
export function createIdentity(environment: IdentityEnvironment): Identity {
  const missing = NEEDED.filter((name) => environment[name] === '')
  const problems = [...federationProblems(environment), ...adminKeyProblems(environment)]
  if (problems.length > 0) throw new ConfigurationError(problems)
  if (missing.length === NEEDED.length) {
    if (environment.COGNITO_ADMIN_ACCESS_KEY_ID !== undefined && environment.COGNITO_ADMIN_ACCESS_KEY_ID !== '') {
      throw new ConfigurationError(['COGNITO_ADMIN_ACCESS_KEY_ID: needed with the other values of the sign-in'])
    }
    if (environment.COGNITO_DOMAIN !== undefined) {
      throw new ConfigurationError(['COGNITO_DOMAIN: needed with the other values of the sign-in'])
    }
    const none = new NoIdentityProvider()
    const key = randomBytes(32).toString('base64url')
    return {
      provider: none,
      accounts: none,
      own: none,
      admin: none,
      verifier: none,
      federation: null,
      cipher: new SymmetricSecretCipher(key),
      hashAddress: addressHasher(key)
    }
  }
  if (missing.length > 0) {
    throw new ConfigurationError(missing.map((name) => `${name}: needed with the other values of the sign-in`))
  }
  const { COGNITO_ENDPOINT: endpoint, COGNITO_DOMAIN: domain, SITE_URL: siteUrl } = environment
  const settings = {
    userPoolId: environment.COGNITO_USER_POOL_ID,
    clientId: environment.COGNITO_CLIENT_ID,
    clientSecret: environment.COGNITO_CLIENT_SECRET,
    ...(endpoint !== undefined && { endpoint })
  }
  const { COGNITO_ADMIN_ACCESS_KEY_ID: accessKeyId = '', COGNITO_ADMIN_SECRET_ACCESS_KEY: secretAccessKey = '' } =
    environment
  const verifier = new CognitoTokenVerifier(settings)
  return {
    provider: new CognitoIdentityProvider(settings, verifier),
    accounts: new CognitoAccountIdentities(settings),
    own: new CognitoOwnIdentity(settings),
    // Without the key of the administrator the reset is refused as an answer that never came, and the rest of the sign-in works
    admin:
      accessKeyId === ''
        ? new NoIdentityProvider()
        : new CognitoAdminIdentity({ ...settings, credentials: { accessKeyId, secretAccessKey } }),
    verifier,
    federation:
      domain === undefined || siteUrl === undefined
        ? null
        : new CognitoHostedSignIn(
            { domain, siteUrl, clientId: settings.clientId, clientSecret: settings.clientSecret },
            verifier
          ),
    cipher: new SymmetricSecretCipher(environment.SESSIONS_KEY),
    hashAddress: addressHasher(environment.SESSIONS_KEY)
  }
}
