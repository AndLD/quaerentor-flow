import { IdentityUnavailable } from '../../src/accounts/application/identity-provider.js'
import { CognitoIdentityProvider } from '../../src/accounts/infrastructure/cognito-identity-provider.js'
import { CognitoOwnIdentity } from '../../src/accounts/infrastructure/cognito-own-identity.js'
import { CognitoTokenVerifier } from '../../src/accounts/infrastructure/cognito-token-verifier.js'
import { CognitoStub, STUB_CODE } from '../support/accounts/cognito-stub.js'

const NEW_PASSWORD = 'a password of ten and more'

describe("a signed-in person's own calls to Cognito", () => {
  const cognito = new CognitoStub()
  let own: CognitoOwnIdentity
  let provider: CognitoIdentityProvider

  beforeAll(async () => {
    await cognito.start()
    const settings = {
      userPoolId: cognito.userPoolId,
      clientId: cognito.clientId,
      clientSecret: cognito.clientSecret,
      endpoint: cognito.url
    }
    own = new CognitoOwnIdentity(settings)
    provider = new CognitoIdentityProvider(settings, new CognitoTokenVerifier(settings))
  })

  beforeEach(() => {
    cognito.failing = null
    cognito.hidesEmail = false
    cognito.calls.length = 0
  })

  afterAll(async () => {
    await cognito.stop()
  })

  it("writes the person's language, which their next sign-in tells", async () => {
    const ann = cognito.add({ email: 'ann@example.com', locale: 'uk' })

    await own.setLanguage(cognito.accessTokenOf(ann), 'en')

    expect((await provider.signIn(ann.email, ann.password)).person.language).toBe('en')
    expect(cognito.calls).toEqual(['UpdateUserAttributes', 'InitiateAuth'])
  })

  it('keeps the old email until the new one is confirmed, and then gives the one the pool has', async () => {
    const bob = cognito.add({ email: 'bob@example.com' })
    const token = cognito.accessTokenOf(bob)

    await own.requestEmailChange(token, 'bob@example.net')
    expect((await provider.signIn('bob@example.com', bob.password)).person.email).toBe('bob@example.com')
    await expect(own.confirmEmailChange(token, '000000')).rejects.toMatchObject({ reason: 'code_refused' })
    expect(await own.confirmEmailChange(token, STUB_CODE)).toBe('bob@example.net')

    expect((await provider.signIn('bob@example.net', bob.password)).person.email).toBe('bob@example.net')
    await expect(provider.signIn('bob@example.com', bob.password)).rejects.toMatchObject({ reason: 'credentials' })
    await expect(own.confirmEmailChange(token, STUB_CODE)).rejects.toMatchObject({ reason: 'code_refused' })
  })

  it('is no answer when the pool gives no email after the code', async () => {
    const hal = cognito.add({ email: 'hal@example.com' })
    const token = cognito.accessTokenOf(hal)
    await own.requestEmailChange(token, 'hal@example.net')

    cognito.hidesEmail = true
    await expect(own.confirmEmailChange(token, STUB_CODE)).rejects.toThrow(IdentityUnavailable)
  })

  it('refuses an email that another account has, when it is asked for and when it is confirmed', async () => {
    const cleo = cognito.add({ email: 'cleo@example.com' })
    const dan = cognito.add({ email: 'dan@example.com' })
    const token = cognito.accessTokenOf(dan)

    await expect(own.requestEmailChange(token, 'CLEO@example.com')).rejects.toMatchObject({ reason: 'email_taken' })
    await own.requestEmailChange(token, 'dan@example.net')
    cleo.email = 'dan@example.net'
    await expect(own.confirmEmailChange(token, STUB_CODE)).rejects.toMatchObject({ reason: 'email_taken' })
  })

  it('changes the password when the current one is right, and tells a wrong one from a weak new one', async () => {
    const eve = cognito.add({ email: 'eve@example.com', password: 'the old password' })
    const token = cognito.accessTokenOf(eve)

    await expect(own.changePassword(token, 'not the password', NEW_PASSWORD)).rejects.toMatchObject({
      reason: 'current_password_refused'
    })
    await expect(own.changePassword(token, 'the old password', 'short')).rejects.toMatchObject({
      reason: 'password_refused'
    })
    await own.changePassword(token, 'the old password', NEW_PASSWORD)

    await expect(provider.signIn(eve.email, 'the old password')).rejects.toMatchObject({ reason: 'credentials' })
    await expect(provider.signIn(eve.email, NEW_PASSWORD)).resolves.toBeDefined()
  })

  it('is refused for a token that is not of the pool, has expired, or names no one, as no answer', async () => {
    const fay = cognito.add({ email: 'fay@example.com' })
    cognito.accessTokenSeconds = -60
    const expired = cognito.accessTokenOf(fay)
    cognito.accessTokenSeconds = 900

    for (const token of [expired, 'not.a.token', cognito.sign({ sub: 'nobody', token_use: 'access' })]) {
      await expect(own.setLanguage(token, 'en')).rejects.toThrow(IdentityUnavailable)
    }
  })

  it('tells too many attempts apart from no answer', async () => {
    const gus = cognito.add({ email: 'gus@example.com' })
    const token = cognito.accessTokenOf(gus)

    cognito.failing = 'LimitExceededException'
    await expect(own.setLanguage(token, 'en')).rejects.toMatchObject({ reason: 'too_many_attempts' })
    await expect(own.requestEmailChange(token, 'gus@example.net')).rejects.toMatchObject({
      reason: 'too_many_attempts'
    })
    await expect(own.confirmEmailChange(token, STUB_CODE)).rejects.toMatchObject({ reason: 'too_many_attempts' })
    await expect(own.changePassword(token, 'a', NEW_PASSWORD)).rejects.toMatchObject({ reason: 'too_many_attempts' })
    cognito.failing = 'ResourceNotFoundException'
    await expect(own.setLanguage(token, 'en')).rejects.toThrow(IdentityUnavailable)
  })
})
