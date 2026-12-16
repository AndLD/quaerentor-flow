import { generateKeyPairSync } from 'node:crypto'
import {
  IdentityUnavailable,
  type SecondFactorChallenge,
  SecondFactorNeeded
} from '../../src/accounts/application/identity-provider.js'
import { CognitoIdentityProvider } from '../../src/accounts/infrastructure/cognito-identity-provider.js'
import { CognitoTokenVerifier } from '../../src/accounts/infrastructure/cognito-token-verifier.js'
import { CognitoStub, STUB_AUTHENTICATOR_CODE } from '../support/accounts/cognito-stub.js'

/** The adapters of Cognito over a started stub; new ones have read no key yet. */
function adaptersOf(cognito: CognitoStub): { verifier: CognitoTokenVerifier; provider: CognitoIdentityProvider } {
  const settings = {
    userPoolId: cognito.userPoolId,
    clientId: cognito.clientId,
    clientSecret: cognito.clientSecret,
    endpoint: cognito.url
  }
  const verifier = new CognitoTokenVerifier(settings)
  return { verifier, provider: new CognitoIdentityProvider(settings, verifier) }
}

describe('the adapters of Cognito', () => {
  const cognito = new CognitoStub()
  const ann = cognito.add({ email: 'ann@example.com', locale: 'en' })
  let verifier: CognitoTokenVerifier
  let provider: CognitoIdentityProvider

  beforeAll(async () => {
    await cognito.start()
  })

  beforeEach(() => {
    cognito.accessTokenSeconds = 900
    cognito.publishesKeys = true
    cognito.failing = null
    ;({ verifier, provider } = adaptersOf(cognito))
  })

  afterAll(async () => {
    await cognito.stop()
  })

  describe('the check of an access token', () => {
    it("takes the pool's own, and tells an expired one apart", async () => {
      expect(await verifier.verify(cognito.accessTokenOf(ann))).toEqual({ state: 'valid', subject: ann.sub })
      cognito.accessTokenSeconds = -60
      expect(await verifier.verify(cognito.accessTokenOf(ann))).toEqual({ state: 'expired' })
    })

    it.each<[string, () => string]>([
      [
        'signed with another key',
        () => cognito.sign(access(), generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey)
      ],
      ['of another client', () => cognito.sign({ ...access(), client_id: 'another' })],
      [
        'of another pool',
        () => cognito.sign({ ...access(), iss: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_Other' })
      ],
      ['made as an id token', () => cognito.sign({ ...access(), token_use: 'id' })],
      ['that is not a token', () => 'nonsense']
    ])('refuses one %s', async (_what, token) => {
      expect(await verifier.verify(token())).toEqual({ state: 'refused' })
    })

    it("tells nothing of a token while the pool's keys cannot be read", async () => {
      cognito.publishesKeys = false

      await expect(verifier.verify(cognito.accessTokenOf(ann))).rejects.toThrow(IdentityUnavailable)
    })
  })

  const access = (): Record<string, unknown> => ({
    sub: ann.sub,
    token_use: 'access',
    client_id: cognito.clientId
  })

  describe('the person of an id token', () => {
    const idTokenWith = (claims: Record<string, unknown>): string =>
      cognito.sign({ sub: 'gail', token_use: 'id', aud: cognito.clientId, ...claims })
    const google = (nickname?: string): string =>
      idTokenWith({ 'cognito:username': 'google_1', name: 'gail@example.com', ...(nickname && { nickname }) })

    it.each<[string | undefined, boolean]>([
      ['true', true],
      ['false', false],
      [undefined, false]
    ])('whom only Google signs in has the email of Google, confirmed or not (%s)', async (claim, emailConfirmed) => {
      expect(await verifier.personOf(google(claim))).toMatchObject({
        email: 'gail@example.com',
        emailConfirmed,
        googleOnly: true
      })
    })

    it.each([true, false])(
      "of an account has the account's own email, whatever Google says (%s)",
      async (confirmed) => {
        const token = idTokenWith({
          'cognito:username': 'the-sub',
          email: 'own@example.com',
          email_verified: confirmed,
          name: 'google@example.com',
          nickname: String(!confirmed)
        })
        expect(await verifier.personOf(token)).toMatchObject({
          email: 'own@example.com',
          emailConfirmed: confirmed,
          googleOnly: false
        })
      }
    )

    it('is refused without the email its kind of user is known by', async () => {
      const own = idTokenWith({ 'cognito:username': 'the-sub', name: 'google@example.com', nickname: 'true' })
      await expect(verifier.personOf(own)).rejects.toThrow()
      const onlyGoogle = idTokenWith({
        'cognito:username': 'google_1',
        email: 'gail@example.com',
        email_verified: true
      })
      await expect(verifier.personOf(onlyGoogle)).rejects.toThrow()
    })
  })

  describe('the sign-in', () => {
    it('gives the tokens and the person, with the language only when the service speaks it', async () => {
      cognito.add({ email: 'olena@example.com', locale: 'fr-FR' })
      cognito.add({ email: 'bob@example.com' })

      const signedIn = await provider.signIn('Ann@example.com', ann.password)

      expect(signedIn.person).toEqual({
        subject: ann.sub,
        email: 'ann@example.com',
        language: 'en',
        emailConfirmed: true,
        googleOnly: false
      })
      expect(await verifier.verify(signedIn.tokens.accessToken)).toMatchObject({ state: 'valid' })
      expect((await provider.signIn('olena@example.com', ann.password)).person.language).toBeNull()
      expect((await provider.signIn('bob@example.com', ann.password)).person.language).toBeNull()
    })

    it('refuses a wrong password and an unknown person alike, and an unconfirmed email by its name', async () => {
      cognito.add({ email: 'new@example.com', confirmed: false })

      await expect(provider.signIn(ann.email, 'wrong')).rejects.toMatchObject({ reason: 'credentials' })
      await expect(provider.signIn('nobody@example.com', 'x')).rejects.toMatchObject({ reason: 'credentials' })
      await expect(provider.signIn('new@example.com', ann.password)).rejects.toMatchObject({
        reason: 'email_not_confirmed'
      })
    })

    it('tells too many attempts from no answer', async () => {
      cognito.failing = 'LimitExceededException'
      await expect(provider.signIn(ann.email, ann.password)).rejects.toMatchObject({ reason: 'too_many_attempts' })
      cognito.failing = null
      cognito.publishesKeys = false
      await expect(provider.signIn(ann.email, ann.password)).rejects.toThrow(IdentityUnavailable)
      cognito.failing = 'InvalidParameterException'
      await expect(provider.signIn(ann.email, ann.password)).rejects.toThrow(IdentityUnavailable)
    })
  })

  describe('the second factor', () => {
    const challengeOf = async (email: string, password: string): Promise<SecondFactorChallenge> => {
      const refused: unknown = await provider.signIn(email, password).catch((error: unknown) => error)
      if (!(refused instanceof SecondFactorNeeded)) throw new Error('The pool asked for no second factor')
      return refused.challenge
    }

    it('is asked of a person with an authenticator app, named by the pool, and signs them in with its code', async () => {
      const max = cognito.add({ email: 'max@example.com', authenticator: 'on' })

      const challenge = await challengeOf('Max@example.com', max.password)

      expect(challenge.username).toBe(max.sub)
      await expect(provider.answerSecondFactor(challenge, '000000')).rejects.toMatchObject({ reason: 'code_refused' })
      const signedIn = await provider.answerSecondFactor(challenge, STUB_AUTHENTICATOR_CODE)
      expect(signedIn.person).toMatchObject({ subject: max.sub, emailConfirmed: true, googleOnly: false })
      expect(await verifier.verify(signedIn.tokens.accessToken)).toMatchObject({ state: 'valid' })
    })

    it('is over once it was answered, and never known for another wait', async () => {
      const ned = cognito.add({ email: 'ned@example.com', authenticator: 'on' })
      const challenge = await challengeOf(ned.email, ned.password)
      await provider.answerSecondFactor(challenge, STUB_AUTHENTICATOR_CODE)

      const expired = { reason: 'sign_in_expired' }
      await expect(provider.answerSecondFactor(challenge, STUB_AUTHENTICATOR_CODE)).rejects.toMatchObject(expired)
      const another = { ...(await challengeOf(ned.email, ned.password)), username: ann.sub }
      await expect(provider.answerSecondFactor(another, STUB_AUTHENTICATOR_CODE)).rejects.toMatchObject(expired)
    })

    it('answers by the email when the pool gives no name of its own', async () => {
      cognito.namesChallenges = false
      const ora = cognito.add({ email: 'ora@example.com', authenticator: 'on' })

      expect((await challengeOf(ora.email, ora.password)).username).toBe('ora@example.com')
      cognito.namesChallenges = true
    })
  })

  describe('the check of a password', () => {
    it('takes the right one and leaves no session behind it, and refuses a wrong one', async () => {
      cognito.calls.length = 0

      expect(await provider.checkPassword(ann.email, ann.password)).toBe(true)
      expect(cognito.calls).toEqual(['InitiateAuth', 'RevokeToken'])
      expect(await provider.checkPassword(ann.email, 'wrong')).toBe(false)
    })

    it('takes the right one of an account with an authenticator app, which the pool would ask for next', async () => {
      const liz = cognito.add({ email: 'liz@example.com', authenticator: 'on' })
      cognito.calls.length = 0

      expect(await provider.checkPassword(liz.email, liz.password)).toBe(true)
      expect(cognito.calls).toEqual(['InitiateAuth'])
    })

    it('tells too many attempts and no answer from a wrong password', async () => {
      cognito.failing = 'LimitExceededException'
      await expect(provider.checkPassword(ann.email, ann.password)).rejects.toMatchObject({
        reason: 'too_many_attempts'
      })
      cognito.failing = 'InternalErrorException'
      await expect(provider.checkPassword(ann.email, ann.password)).rejects.toThrow(IdentityUnavailable)
    })
  })

  it('refreshes the tokens of a session until they are revoked', async () => {
    const { tokens } = await provider.signIn(ann.email, ann.password)

    const next = await provider.refresh(tokens.refreshToken)

    expect(next.refreshToken).toBe(tokens.refreshToken)
    expect(await verifier.verify(next.accessToken)).toEqual({ state: 'valid', subject: ann.sub })
    await provider.revoke(tokens.refreshToken)
    await expect(provider.refresh(tokens.refreshToken)).rejects.toMatchObject({ reason: 'credentials' })
  })

  it('takes the new refresh token of a pool that rotates them', async () => {
    const { tokens } = await provider.signIn(ann.email, ann.password)
    cognito.rotates = true

    const next = await provider.refresh(tokens.refreshToken)
    cognito.rotates = false

    expect(next.refreshToken).not.toBe(tokens.refreshToken)
    await expect(provider.refresh(tokens.refreshToken)).rejects.toMatchObject({ reason: 'credentials' })
    await expect(provider.refresh(next.refreshToken)).resolves.toBeDefined()
  })

  it("asks AWS at the region's address when no other is given", async () => {
    const asked: string[] = []
    const original = globalThis.fetch
    globalThis.fetch = (input): Promise<Response> => {
      asked.push(input instanceof Request ? input.url : String(input))
      return Promise.reject(new Error('no network in a test'))
    }
    const settings = { userPoolId: cognito.userPoolId, clientId: 'c', clientSecret: 's' }
    const atAws = new CognitoTokenVerifier(settings)
    expect(new CognitoIdentityProvider(settings, atAws)).toBeDefined()

    await expect(atAws.verify(cognito.accessTokenOf(ann))).rejects.toThrow(IdentityUnavailable)

    globalThis.fetch = original
    expect(asked[0]).toBe(`https://cognito-idp.eu-central-1.amazonaws.com/${cognito.userPoolId}/.well-known/jwks.json`)
  })
})
