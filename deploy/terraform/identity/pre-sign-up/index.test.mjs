import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, beforeEach, describe, test } from 'node:test'
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider'
import {
  CognitoStub,
  GOOGLE_MAPPING,
  googleIdOf
} from '../../../../packages/modules/test/support/accounts/cognito-stub.ts'
import {
  EMAIL_NOT_VERIFIED,
  GOOGLE_EMAIL,
  GOOGLE_EMAIL_VERIFIED,
  GOOGLE_HOLDS_THE_EMAIL,
  GOOGLE_PROOF,
  preSignUpWith
} from './index.mjs'

/** A client that answers each command by its name, and remembers what it was sent. */
const fakeClient = (users) => {
  const sent = []
  return {
    sent,
    send: async (command) => {
      sent.push({ name: command.constructor.name, input: command.input })
      return command.constructor.name === 'ListUsersCommand' ? { Users: users } : {}
    }
  }
}

const userOf = (Username, UserStatus, verified) => ({
  Username,
  UserStatus,
  Attributes: [{ Name: 'email_verified', Value: String(verified) }]
})

const googleEvent = (email, verified = 'true') => ({
  triggerSource: 'PreSignUp_ExternalProvider',
  userPoolId: 'eu-central-1_Pool',
  userName: 'google_1234567890',
  request: { userAttributes: { [GOOGLE_EMAIL]: email, [GOOGLE_EMAIL_VERIFIED]: verified } },
  response: {}
})

describe('the trigger alone', () => {
  test("reads what Google says where the pool's mapping puts it, apart from the account's own email", () => {
    const block = /attribute_mapping = \{([^}]+)\}/.exec(
      readFileSync(new URL('../google.tf', import.meta.url), 'utf8')
    )[1]
    const mapping = Object.fromEntries([...block.matchAll(/(\w+)\s*= "(\w+)"/g)].map(([, to, from]) => [to, from]))
    assert.deepEqual(mapping, {
      username: 'sub',
      [GOOGLE_EMAIL]: 'email',
      [GOOGLE_EMAIL_VERIFIED]: 'email_verified'
    })
    assert.deepEqual({ username: 'sub', ...GOOGLE_MAPPING }, mapping)
  })

  test("links a Google sign-in into the confirmed password account of its email, by Google's id", async () => {
    const client = fakeClient([userOf('the-sub', 'CONFIRMED', true)])
    await preSignUpWith(client)(googleEvent('a@example.com'))

    assert.deepEqual(client.sent[0].input.Filter, 'email = "a@example.com"')
    assert.deepEqual(client.sent[1], {
      name: 'AdminLinkProviderForUserCommand',
      input: {
        UserPoolId: 'eu-central-1_Pool',
        DestinationUser: { ProviderName: 'Cognito', ProviderAttributeValue: 'the-sub' },
        SourceUser: {
          ProviderName: 'Google',
          ProviderAttributeName: 'Cognito_Subject',
          ProviderAttributeValue: '1234567890'
        }
      }
    })
  })

  test('never links an account whose email is not confirmed, and drops that waiting sign-up', async () => {
    const client = fakeClient([userOf('the-sub', 'UNCONFIRMED', false)])
    await preSignUpWith(client)(googleEvent('a@example.com'))

    assert.deepEqual(
      client.sent.map(({ name }) => name),
      ['ListUsersCommand', 'AdminDeleteUserCommand']
    )
  })

  test('refuses an email that Google has not verified, before it looks for anyone', async () => {
    const client = fakeClient([userOf('the-sub', 'CONFIRMED', true)])
    await assert.rejects(preSignUpWith(client)(googleEvent('a@example.com', 'false')), new RegExp(EMAIL_NOT_VERIFIED))
    assert.equal(client.sent.length, 0)
  })

  test('quotes the email inside the filter', async () => {
    const client = fakeClient([])
    await preSignUpWith(client)(googleEvent('a"b\\c@example.com'))
    assert.equal(client.sent[0].input.Filter, 'email = "a\\"b\\\\c@example.com"')
  })

  const signUpOf = (email, token) => ({
    triggerSource: 'PreSignUp_SignUp',
    userPoolId: 'eu-central-1_Pool',
    userName: email,
    request: {
      userAttributes: { email },
      ...(token !== undefined && { clientMetadata: { [GOOGLE_PROOF]: token } })
    },
    response: {}
  })

  test('lets only the Google user of the email add a password to it, proved by their access token, with no code', async () => {
    const tokenOf =
      (Username, email, verified = 'true') =>
      async () => ({
        Username,
        UserAttributes: [
          { Name: GOOGLE_EMAIL, Value: email },
          { Name: GOOGLE_EMAIL_VERIFIED, Value: verified }
        ]
      })
    const trigger = (holder) => {
      const client = fakeClient([userOf('Google_1', 'EXTERNAL_PROVIDER', true)])
      return preSignUpWith({
        send: (command) =>
          command.constructor.name === 'GetUserCommand' ? holder(command.input.AccessToken) : client.send(command)
      })
    }
    const signUp = () => signUpOf('a@example.com', 't')

    const own = await trigger(tokenOf('google_1', 'A@example.com'))(signUp())
    assert.deepEqual(own.response, { autoConfirmUser: true, autoVerifyEmail: true })

    const refused = new RegExp(GOOGLE_HOLDS_THE_EMAIL)
    await assert.rejects(trigger(tokenOf('google_2', 'b@example.com'))(signUp()), refused)
    await assert.rejects(trigger(tokenOf('google_1', 'a@example.com', 'false'))(signUp()), refused)
    // An account with a password whose linked Google has this email is not the user that only Google signs in
    await assert.rejects(trigger(tokenOf('the-sub', 'a@example.com'))(signUp()), refused)
    const notAuthorized = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAuthorizedException' }))
    await assert.rejects(trigger(notAuthorized)(signUp()), refused)
    await assert.rejects(trigger(() => Promise.reject(new Error('a timeout')))(signUp()), /a timeout/)
  })

  test('refuses a password for an email that a Google account holds, by any case, and lets any other through', async () => {
    const client = fakeClient([userOf('Google_1', 'EXTERNAL_PROVIDER', true)])
    await assert.rejects(preSignUpWith(client)(signUpOf('a@example.com')), new RegExp(GOOGLE_HOLDS_THE_EMAIL))

    const none = fakeClient([])
    const signUp = signUpOf('A@example.com')
    assert.equal(await preSignUpWith(none)(signUp), signUp)
    assert.deepEqual(
      none.sent.map(({ input }) => input.Filter),
      [`${GOOGLE_EMAIL} = "A@example.com"`, `${GOOGLE_EMAIL} = "a@example.com"`]
    )
    // An account whose linked Google has this email does not hold it: its own email is another
    await preSignUpWith(fakeClient([userOf('the-sub', 'CONFIRMED', true)]))(signUpOf('a@example.com'))
  })

  test('leaves the other providers and the other sources alone', async () => {
    const client = fakeClient([userOf('the-sub', 'CONFIRMED', true)])
    await preSignUpWith(client)({ ...googleEvent('a@example.com'), userName: 'facebook_1' })
    await preSignUpWith(client)({ ...googleEvent('a@example.com'), triggerSource: 'PreSignUp_AdminCreateUser' })
    assert.equal(client.sent.length, 0)
  })
})

describe('the linking, against the stub of Cognito', () => {
  const CALLBACK = 'http://localhost/api/session/google/callback'
  let stub

  before(async () => {
    stub = await new CognitoStub().start()
    stub.callbackUrls.push(CALLBACK)
    const client = new CognitoIdentityProviderClient({
      region: 'eu-central-1',
      endpoint: stub.url,
      credentials: { accessKeyId: 'stub', secretAccessKey: 'stub' }
    })
    stub.preSignUp = preSignUpWith(client)
  })

  after(() => stub.stop())

  beforeEach(() => {
    stub.people.splice(0)
  })

  /** A sign-in with Google as the API makes it, through the pool's pages: the place it comes back to, with a code or an error. */
  async function signInWithGoogle(email, verified = true) {
    const verifier = randomBytes(32).toString('base64url')
    const authorize = new URL('/oauth2/authorize', stub.url)
    authorize.search = new URLSearchParams({
      response_type: 'code',
      client_id: stub.clientId,
      redirect_uri: CALLBACK,
      identity_provider: 'Google',
      scope: 'openid email profile aws.cognito.signin.user.admin',
      state: 'the-state',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256'
    }).toString()
    const page = await (await fetch(authorize)).text()
    const request = /name="request" value="([^"]+)"/.exec(page)[1]
    const chosen = await fetch(new URL('/stub-google', stub.url), {
      method: 'POST',
      body: new URLSearchParams({ request, email, ...(verified && { verified: 'on' }) }),
      redirect: 'manual'
    })
    const back = new URL(chosen.headers.get('location'))
    const code = back.searchParams.get('code')
    if (code === null) return { error: back.searchParams.get('error_description') }
    const tokens = await fetch(new URL('/oauth2/token', stub.url), {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${stub.clientId}:${stub.clientSecret}`).toString('base64')}` },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: CALLBACK,
        code_verifier: verifier
      })
    })
    const { id_token: idToken } = await tokens.json()
    return { sub: JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString()).sub }
  }

  test('a new Google user is a user of their own', async () => {
    const { sub } = await signInWithGoogle('new@example.com')

    assert.equal(stub.people.length, 1)
    assert.equal(stub.people[0].sub, sub)
    assert.equal(stub.people[0].googleId, googleIdOf('new@example.com'))
  })

  test('a Google sign-in for an existing password user is that user, from the second try that the API makes', async () => {
    const own = stub.add({ email: 'both@example.com' })

    assert.match((await signInWithGoogle('Both@example.com')).error, /Already found an entry for username Google_/)
    assert.equal((await signInWithGoogle('both@example.com')).sub, own.sub)
    assert.equal(stub.people.length, 1)
    assert.deepEqual(own.linkedGoogleIds, [googleIdOf('both@example.com')])
  })

  test('an unconfirmed email is not linked: the waiting sign-up gives way to the Google account', async () => {
    const waiting = stub.add({ email: 'waits@example.com', confirmed: false })
    const { sub } = await signInWithGoogle('waits@example.com')

    assert.notEqual(sub, waiting.sub)
    assert.deepEqual(waiting.linkedGoogleIds, [])
    assert.deepEqual(
      stub.people.map(({ sub: known }) => known),
      [sub]
    )
  })

  test("a later sign-in with Google leaves a linked account's own email as it is", async () => {
    const own = stub.add({ email: 'old@example.com' })
    await signInWithGoogle('old@example.com')
    own.email = 'new@example.com'

    assert.equal((await signInWithGoogle('old@example.com', false)).sub, own.sub)
    assert.equal(own.email, 'new@example.com')
    assert.equal(own[GOOGLE_EMAIL], 'old@example.com')
    assert.equal(own.confirmed, true)
  })

  test('an email that Google has not verified signs no one in', async () => {
    stub.add({ email: 'claimed@example.com' })
    assert.match((await signInWithGoogle('claimed@example.com', false)).error, new RegExp(EMAIL_NOT_VERIFIED))
    assert.equal(stub.people.length, 1)
  })
})
