import { IdentityUnavailable } from '../../src/accounts/application/identity-provider.js'
import { CognitoAccountIdentities } from '../../src/accounts/infrastructure/cognito-account-identities.js'
import { CognitoIdentityProvider } from '../../src/accounts/infrastructure/cognito-identity-provider.js'
import { CognitoTokenVerifier } from '../../src/accounts/infrastructure/cognito-token-verifier.js'
import { CognitoStub, STUB_CODE } from '../support/accounts/cognito-stub.js'

const PASSWORD = 'a password of ten and more'

describe('the account flows of Cognito', () => {
  const cognito = new CognitoStub()
  let accounts: CognitoAccountIdentities
  let provider: CognitoIdentityProvider

  beforeAll(async () => {
    await cognito.start()
    const settings = {
      userPoolId: cognito.userPoolId,
      clientId: cognito.clientId,
      clientSecret: cognito.clientSecret,
      endpoint: cognito.url
    }
    accounts = new CognitoAccountIdentities(settings)
    provider = new CognitoIdentityProvider(settings, new CognitoTokenVerifier(settings))
  })

  beforeEach(() => {
    cognito.failing = null
    cognito.calls.length = 0
  })

  afterAll(async () => {
    await cognito.stop()
  })

  it('makes an account that is signed into once its email is confirmed, in the language it was made in', async () => {
    await accounts.signUp({ email: 'ann@example.com', password: PASSWORD, language: 'en' })

    await expect(provider.signIn('Ann@example.com', PASSWORD)).rejects.toMatchObject({ reason: 'email_not_confirmed' })
    await accounts.confirmSignUp('ann@example.com', STUB_CODE)
    const { person } = await provider.signIn('Ann@example.com', PASSWORD)

    expect(person).toMatchObject({ email: 'ann@example.com', language: 'en' })
    expect(cognito.calls).toEqual(['SignUp', 'InitiateAuth', 'ConfirmSignUp', 'InitiateAuth'])
  })

  it('refuses a password for an email that a Google account holds, and takes any other failure of the trigger as no answer', async () => {
    cognito.preSignUp = () => Promise.reject(new Error('This email signs in with Google'))
    await expect(
      accounts.signUp({ email: 'gail@example.com', password: PASSWORD, language: 'en' })
    ).rejects.toMatchObject({
      reason: 'email_taken'
    })
    cognito.preSignUp = () => Promise.reject(new Error('Task timed out'))
    await expect(accounts.signUp({ email: 'gail@example.com', password: PASSWORD, language: 'en' })).rejects.toThrow(
      IdentityUnavailable
    )
    cognito.preSignUp = null
  })

  it("checks an account's password without leaving a session open, and takes a wrong one or an unknown email as no", async () => {
    cognito.add({ email: 'pat@example.com', password: PASSWORD })

    expect(await provider.checkPassword('Pat@example.com', PASSWORD)).toBe(true)
    expect(cognito.calls).toEqual(['InitiateAuth', 'RevokeToken'])
    expect(await provider.checkPassword('pat@example.com', 'a guess')).toBe(false)
    expect(await provider.checkPassword('nobody@example.com', PASSWORD)).toBe(false)
    cognito.failing = 'InternalErrorException'
    await expect(provider.checkPassword('pat@example.com', PASSWORD)).rejects.toThrow(IdentityUnavailable)
  })

  it('refuses an email that has an account, by any case, and a password under the policy', async () => {
    cognito.add({ email: 'bob@example.com' })

    await expect(
      accounts.signUp({ email: 'BOB@example.com', password: PASSWORD, language: 'uk' })
    ).rejects.toMatchObject({
      reason: 'email_taken'
    })
    await expect(
      accounts.signUp({ email: 'new@example.com', password: 'short', language: 'uk' })
    ).rejects.toMatchObject({
      reason: 'password_refused'
    })
  })

  it('keeps the password of the first sign-up of an email that waits for its code, whatever a second sign-up brings (I-183)', async () => {
    const SECOND = 'the second password chosen'
    await accounts.signUp({ email: 'twice@example.com', password: PASSWORD, language: 'en' })

    await expect(
      accounts.signUp({ email: 'Twice@Example.com', password: SECOND, language: 'en' })
    ).rejects.toMatchObject({ reason: 'email_taken' })
    // Neither password signs in before the code; the second one never does after it
    await expect(provider.signIn('twice@example.com', PASSWORD)).rejects.toMatchObject({
      reason: 'email_not_confirmed'
    })
    await accounts.resendConfirmation('twice@example.com')
    await accounts.confirmSignUp('twice@example.com', STUB_CODE)

    await expect(provider.signIn('twice@example.com', SECOND)).rejects.toMatchObject({ reason: 'credentials' })
    await expect(provider.signIn('twice@example.com', PASSWORD)).resolves.toBeDefined()
  })

  it('resets the password of an account that is confirmed only, never of one that waits for its code (I-183)', async () => {
    await accounts.signUp({ email: 'waiting@example.com', password: PASSWORD, language: 'en' })

    await accounts.forgotPassword('waiting@example.com')
    await expect(
      accounts.resetPassword('waiting@example.com', STUB_CODE, 'a stranger chose this')
    ).rejects.toMatchObject({
      reason: 'code_refused'
    })
    await accounts.confirmSignUp('waiting@example.com', STUB_CODE)

    await expect(provider.signIn('waiting@example.com', PASSWORD)).resolves.toBeDefined()
    await expect(provider.signIn('waiting@example.com', 'a stranger chose this')).rejects.toMatchObject({
      reason: 'credentials'
    })
  })

  it('refuses a wrong code, a code of an account that is confirmed already, and one of nobody, alike', async () => {
    cognito.add({ email: 'wait@example.com', confirmed: false })
    cognito.add({ email: 'done@example.com' })

    await expect(accounts.confirmSignUp('wait@example.com', '000000')).rejects.toMatchObject({ reason: 'code_refused' })
    await expect(accounts.confirmSignUp('done@example.com', STUB_CODE)).rejects.toMatchObject({
      reason: 'code_refused'
    })
    await expect(accounts.confirmSignUp('nobody@example.com', STUB_CODE)).rejects.toMatchObject({
      reason: 'code_refused'
    })
    await expect(accounts.confirmSignUp('wait@example.com', STUB_CODE)).resolves.toBeUndefined()
  })

  it.each([
    ['resending the confirmation', (email: string) => accounts.resendConfirmation(email), 'ResendConfirmationCode'],
    ['asking for a reset', (email: string) => accounts.forgotPassword(email), 'ForgotPassword']
  ])('answers %s alike for a person who is there and for one who is not', async (_what, call, name) => {
    cognito.add({ email: 'wait@example.com', confirmed: false })
    cognito.add({ email: 'done@example.com' })

    for (const email of ['wait@example.com', 'done@example.com', 'nobody@example.com']) {
      await expect(call(email)).resolves.toBeUndefined()
    }
    expect(cognito.calls).toEqual([name, name, name])
  })

  it.each([
    ['resending the confirmation', (email: string) => accounts.resendConfirmation(email)],
    ['asking for a reset', (email: string) => accounts.forgotPassword(email)]
  ])('tells too many attempts and no answer apart when %s', async (_what, call) => {
    cognito.failing = 'LimitExceededException'
    await expect(call('ann@example.com')).rejects.toMatchObject({ reason: 'too_many_attempts' })
    cognito.failing = 'ResourceNotFoundException'
    await expect(call('ann@example.com')).rejects.toThrow(IdentityUnavailable)
  })

  it('sets a new password with the code, and refuses a wrong code, a weak password and an unknown person', async () => {
    const ann = cognito.add({ email: 'ann@example.com', password: 'the old password' })

    await expect(accounts.resetPassword(ann.email, '000000', PASSWORD)).rejects.toMatchObject({
      reason: 'code_refused'
    })
    await expect(accounts.resetPassword(ann.email, STUB_CODE, 'short')).rejects.toMatchObject({
      reason: 'password_refused'
    })
    await expect(accounts.resetPassword('nobody@example.com', STUB_CODE, PASSWORD)).rejects.toMatchObject({
      reason: 'code_refused'
    })
    await accounts.resetPassword(ann.email, STUB_CODE, PASSWORD)

    await expect(provider.signIn(ann.email, 'the old password')).rejects.toMatchObject({ reason: 'credentials' })
    await expect(provider.signIn(ann.email, PASSWORD)).resolves.toBeDefined()
  })

  it('answers the reset of an account whose email is not confirmed as that of anyone with a wrong code (I-183)', async () => {
    cognito.failing = 'UserNotConfirmedException'

    await expect(accounts.resetPassword('anyone@example.com', STUB_CODE, PASSWORD)).rejects.toMatchObject({
      reason: 'code_refused'
    })
  })

  it('gives a password with the proof of a Google user, which only the trigger is told', async () => {
    const told: unknown[] = []
    cognito.preSignUp = (event) => {
      told.push(event.request.clientMetadata)
      event.response.autoConfirmUser = true
      event.response.autoVerifyEmail = true
      return Promise.resolve()
    }

    await accounts.addPassword({ email: 'gus@example.com', password: PASSWORD, language: 'uk' }, 'the-token')
    await accounts.signUp({ email: 'hob@example.com', password: PASSWORD, language: 'uk' })
    cognito.preSignUp = null

    expect(told).toEqual([{ google_access_token: 'the-token' }, undefined])
    await expect(provider.signIn('gus@example.com', PASSWORD)).resolves.toBeDefined()
  })

  it("is refused by the pool when the secret of the client is not the pool's", async () => {
    const strange = new CognitoAccountIdentities({
      userPoolId: cognito.userPoolId,
      clientId: cognito.clientId,
      clientSecret: 'another secret',
      endpoint: cognito.url
    })

    await expect(strange.signUp({ email: 'x@example.com', password: PASSWORD, language: 'uk' })).rejects.toThrow(
      IdentityUnavailable
    )
  })
})
