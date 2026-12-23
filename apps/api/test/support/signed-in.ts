import { randomBytes } from 'node:crypto'
import { accountSchema } from '@quaerentor/contracts'
import { createIdentity, type Identity } from '@quaerentor/modules/accounts'
import {
  type CognitoStub,
  STUB_AUTHENTICATOR_CODE
} from '../../../../packages/modules/test/support/accounts/cognito-stub.js'

/** A user signed in through the API, as their browser is: the cookie it sends back. */
export interface SignedInUser {
  readonly id: string
  readonly cookie: string
}

/** The identity of an API whose user pool is a started stub, as the composition root makes it. */
export const stubIdentity = (cognito: CognitoStub, withAdminKey = true): Identity =>
  createIdentity({
    // The stub takes any key; without one the pool's administrator cannot be asked, as in an environment that sets none
    ...(withAdminKey && {
      COGNITO_ADMIN_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      COGNITO_ADMIN_SECRET_ACCESS_KEY: 'not-a-secret'
    }),
    COGNITO_USER_POOL_ID: cognito.userPoolId,
    COGNITO_CLIENT_ID: cognito.clientId,
    COGNITO_CLIENT_SECRET: cognito.clientSecret,
    COGNITO_ENDPOINT: cognito.url,
    SESSIONS_KEY: randomBytes(32).toString('base64url')
  })

/** Signs a new person of the stub in through the API at `url`. */
export async function signedIn(url: string, cognito: CognitoStub, email: string): Promise<SignedInUser> {
  const { password } = cognito.add({ email })
  const response = await fetch(`${url}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password })
  })
  const [cookie = ''] = (response.headers.get('set-cookie') ?? '').split(';')
  return { id: accountSchema.parse(await response.json()).id, cookie }
}

/** Signs a new person of the stub in with the code of their authenticator app: the session that the admin area accepts (record 0005). */
export async function signedInWithSecondFactor(
  url: string,
  cognito: CognitoStub,
  email: string
): Promise<SignedInUser> {
  const { password } = cognito.add({ email, authenticator: 'on' })
  const first = await fetch(`${url}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password })
  })
  const [pending = ''] = (first.headers.get('set-cookie') ?? '').split(';')
  const response = await fetch(`${url}/api/session/second-factor`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: pending },
    body: JSON.stringify({ code: STUB_AUTHENTICATOR_CODE })
  })
  const [cookie = ''] = (response.headers.get('set-cookie') ?? '').split(';')
  return { id: accountSchema.parse(await response.json()).id, cookie }
}
