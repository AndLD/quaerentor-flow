import { IdentityUnavailable } from '../../src/accounts/application/identity-provider.js'
import { CognitoAdminIdentity } from '../../src/accounts/infrastructure/cognito-admin-identity.js'
import { CognitoIdentityProvider } from '../../src/accounts/infrastructure/cognito-identity-provider.js'
import { CognitoTokenVerifier } from '../../src/accounts/infrastructure/cognito-token-verifier.js'
import { CognitoStub } from '../support/accounts/cognito-stub.js'

describe("the pool's administrator's calls to Cognito", () => {
  const cognito = new CognitoStub()
  let admin: CognitoAdminIdentity
  let provider: CognitoIdentityProvider

  beforeAll(async () => {
    await cognito.start()
    const settings = {
      userPoolId: cognito.userPoolId,
      clientId: cognito.clientId,
      clientSecret: cognito.clientSecret,
      endpoint: cognito.url,
      credentials: { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'not-a-secret' }
    }
    admin = new CognitoAdminIdentity(settings)
    provider = new CognitoIdentityProvider(settings, new CognitoTokenVerifier(settings))
  })

  beforeEach(() => {
    cognito.failing = null
    cognito.calls.length = 0
  })

  afterAll(async () => {
    await cognito.stop()
  })

  it('turns off the authenticator app’s sign-in of a person by their subject, so that the password alone signs them in', async () => {
    const ann = cognito.add({ email: 'ann@example.com', authenticator: 'on' })
    await expect(provider.signIn(ann.email, ann.password)).rejects.toMatchObject({ name: 'SecondFactorNeeded' })

    expect(await admin.resetAuthenticator(ann.sub)).toBe(true)

    expect((await provider.signIn(ann.email, ann.password)).person.email).toBe('ann@example.com')
    expect(cognito.calls).toContain('AdminSetUserMFAPreference')
  })

  it('says so for a person the pool does not know, and for one with no app', async () => {
    const bob = cognito.add({ email: 'bob@example.com' })

    expect(await admin.resetAuthenticator('00000000-0000-4000-8000-000000000000')).toBe(false)
    expect(await admin.resetAuthenticator(bob.sub)).toBe(true)
  })

  it('is no answer when the pool gives none', async () => {
    const cy = cognito.add({ email: 'cy@example.com' })
    cognito.failing = 'InternalErrorException'

    await expect(admin.resetAuthenticator(cy.sub)).rejects.toThrow(IdentityUnavailable)
  })
})
