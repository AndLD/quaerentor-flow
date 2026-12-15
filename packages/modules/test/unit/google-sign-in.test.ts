import { jest } from '@jest/globals'
import { createIdentity } from '../../src/accounts/index.js'
import type { FederatedSignIn } from '../../src/accounts/application/federated-identity.js'
import { codeChallengeOf, GoogleSignIn } from '../../src/accounts/application/federated-sign-in.js'
import type { Identification } from '../../src/accounts/application/identity-provider.js'
import type { OpenedSession } from '../../src/accounts/application/sessions.js'
import { USER_DEFAULTS } from '../../src/accounts/domain/user.js'
import { CognitoHostedSignIn } from '../../src/accounts/infrastructure/cognito-hosted-sign-in.js'
import {
  type CookiesResponse,
  GOOGLE_FLOW_COOKIE,
  GoogleSignInController
} from '../../src/accounts/interfaces/google-sign-in.controller.js'
import { NO_IDENTITY } from '../support/accounts/no-identity.js'

const identification: Identification = {
  tokens: { accessToken: 'access', refreshToken: 'refresh' },
  person: { subject: 'sub-1', email: 'gail@example.com', language: null }
}

const opened: OpenedSession = {
  secret: 'the-secret',
  expiresAt: new Date('2027-01-01T00:00:00Z'),
  user: {
    id: 'u1',
    email: 'gail@example.com',
    name: null,
    avatarKey: null,
    ...USER_DEFAULTS,
    access: 'active',
    createdAt: new Date(0)
  }
}

const federation = (
  exchange: FederatedSignIn['exchange'] = () => Promise.resolve(identification)
): FederatedSignIn => ({
  authorizationUrlOf: ({ state, codeChallenge }) =>
    `https://pool.test/oauth2/authorize?state=${state}&c=${codeChallenge}`,
  exchange
})

/** A response that keeps the cookies it is given. */
const response = (): CookiesResponse & { cookies: string[] } => {
  const cookies: string[] = []
  return {
    cookies,
    setHeader: (_name, value) => {
      cookies.push(...value)
    }
  }
}

const flowCookie = (flow: object): string =>
  `${GOOGLE_FLOW_COOKIE}=${Buffer.from(JSON.stringify(flow)).toString('base64url')}`

describe('the sign-in with Google', () => {
  it("is off without the pool's pages, and begins nothing then", async () => {
    const google = new GoogleSignIn(null, { open: () => Promise.resolve(opened) })

    expect(google.enabled).toBe(false)
    expect(google.start()).toBeNull()
    await expect(google.finish('code', 'verifier', 'en', undefined)).rejects.toThrow('no sign-in with Google')
  })

  it('sends a digest of a random verifier, and opens the session in the language the person began in when Google gives none', async () => {
    const open = jest.fn<(identification: Identification) => Promise<OpenedSession>>(() => Promise.resolve(opened))
    const google = new GoogleSignIn(federation(), { open })
    const started = google.start()

    expect(google.enabled).toBe(true)
    expect(started?.url).toContain(`c=${codeChallengeOf(started?.codeVerifier ?? '')}`)
    expect(started?.state).not.toBe(google.start()?.state)
    await google.finish('code', 'verifier', 'en', 'A browser')
    expect(open.mock.calls[0]?.[0].person.language).toBe('en')
  })

  it('answers that the environment has no Google, and refuses to begin', () => {
    const controller = new GoogleSignInController(new GoogleSignIn(null, { open: () => Promise.resolve(opened) }))

    expect(controller.methods()).toEqual({ google: false })
    expect(() => controller.start({}, response())).toThrow('no sign-in with Google')
  })

  it('takes only a path of this site and a language it speaks to come back to', () => {
    const controller = new GoogleSignInController(
      new GoogleSignIn(federation(), { open: () => Promise.resolve(opened) })
    )
    const answer = response()
    controller.start({ locale: 'fr', next: 'https://elsewhere.test' }, answer)
    const value = answer.cookies[0]?.split(';')[0]?.split('=')[1] ?? ''

    expect(JSON.parse(Buffer.from(value, 'base64url').toString())).toMatchObject({ locale: 'uk', retried: false })
    expect(answer.cookies[0]).toContain('Path=/api/session/google; HttpOnly; Secure; SameSite=Lax')
  })

  it('goes back to the sign-in page for a cookie it cannot read, and for a code the pool does not take', async () => {
    const refused = new GoogleSignIn(
      federation(() => Promise.reject(new Error('invalid_grant'))),
      { open: () => Promise.resolve(opened) }
    )
    const controller = new GoogleSignInController(refused)
    const flow = { state: 's', codeVerifier: 'v', locale: 'en', retried: false }

    expect(await controller.finish({}, { headers: { cookie: `${GOOGLE_FLOW_COOKIE}=not-json` } }, response())).toEqual({
      url: '/uk/sign-in?notice=google-failed'
    })
    expect(await controller.finish({ state: 's' }, { headers: { cookie: flowCookie(flow) } }, response())).toEqual({
      url: '/en/sign-in?notice=google-failed'
    })
    expect(
      await controller.finish({ state: 's', code: 'c' }, { headers: { cookie: flowCookie(flow) } }, response())
    ).toEqual({ url: '/en/sign-in?notice=google-failed' })
    expect(await controller.finish(null, { headers: {} }, response())).toEqual({
      url: '/uk/sign-in?notice=google-failed'
    })
  })
})

describe('the coming back from the pool', () => {
  const flow = { state: 's', codeVerifier: 'v', locale: 'en', next: '/app/bots', retried: false }
  const cookie = (value: object): { headers: { cookie: string; 'user-agent': string } } => ({
    headers: { cookie: flowCookie(value), 'user-agent': 'A browser' }
  })
  const justLinked = { state: 's', error_description: 'Already found an entry for username Google_1' }

  it('opens the session and goes where the person was going, in the language of their account', async () => {
    const controller = new GoogleSignInController(
      new GoogleSignIn(federation(), { open: () => Promise.resolve(opened) })
    )
    const answer = response()

    expect(await controller.finish({ state: 's', code: 'c' }, cookie(flow), answer)).toEqual({ url: '/uk/app/bots' })
    expect(answer.cookies[0]).toMatch(/^session=the-secret; Expires=/)
    expect(answer.cookies[1]).toMatch(/^google_sign_in=; Max-Age=0/)

    const toTheCabinet = { ...flow, next: undefined }
    expect(
      await controller.finish({ state: 's', code: 'c' }, { headers: { cookie: flowCookie(toTheCabinet) } }, response())
    ).toEqual({
      url: '/uk/app'
    })
  })

  it('keeps the path a sign-in was begun for, and begins with no query at all', () => {
    const controller = new GoogleSignInController(
      new GoogleSignIn(federation(), { open: () => Promise.resolve(opened) })
    )
    const answer = response()
    controller.start({ locale: 'en', next: '/app/bots' }, answer)
    controller.start(undefined, answer)
    const flows = answer.cookies.map(
      (line) => JSON.parse(Buffer.from(line.split(';')[0]?.split('=')[1] ?? '', 'base64url').toString()) as object
    )

    expect(flows[0]).toMatchObject({ locale: 'en', next: '/app/bots' })
    expect(flows[1]).toMatchObject({ locale: 'uk' })
    expect(flows[1]).not.toHaveProperty('next')
  })

  it('begins once more after the pool has just linked the account, and not a second time', async () => {
    const controller = new GoogleSignInController(
      new GoogleSignIn(federation(), { open: () => Promise.resolve(opened) })
    )
    const answer = response()

    expect((await controller.finish(justLinked, cookie(flow), answer)).url).toMatch(
      /^https:\/\/pool\.test\/oauth2\/authorize/
    )
    const value = answer.cookies[0]?.split(';')[0]?.split('=')[1] ?? ''
    expect(JSON.parse(Buffer.from(value, 'base64url').toString())).toMatchObject({ retried: true, next: '/app/bots' })
    expect(await controller.finish(justLinked, cookie({ ...flow, retried: true }), response())).toEqual({
      url: '/en/sign-in?notice=google-failed'
    })
    expect(
      await controller.finish({ state: 's', error_description: 'access_denied' }, cookie(flow), response())
    ).toEqual({
      url: '/en/sign-in?notice=google-failed'
    })
  })
})

describe("the pool's pages behind the port", () => {
  const settings = {
    domain: 'https://pool.test',
    siteUrl: 'https://site.test',
    clientId: 'client',
    clientSecret: 'secret'
  }
  const verifier = { personOf: () => Promise.resolve(identification.person) }
  const answering = (status: number, body: unknown): void => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
  }

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("asks the token endpoint with the client's proof, the verifier and the address it sent the browser back to", async () => {
    const fetching = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'a', id_token: 'i', refresh_token: 'r' }), { status: 200 })
      )
    const signedIn = await new CognitoHostedSignIn(settings, verifier).exchange('the-code', 'the-verifier')
    const [address, init] = fetching.mock.calls[0] ?? []
    const body = init?.body as URLSearchParams

    expect((address as URL).toString()).toBe('https://pool.test/oauth2/token')
    expect((init?.headers as Record<string, string>)['authorization']).toBe(
      `Basic ${Buffer.from('client:secret').toString('base64')}`
    )
    expect(body.get('redirect_uri')).toBe('https://site.test/api/session/google/callback')
    expect(body.get('code_verifier')).toBe('the-verifier')
    expect(signedIn).toEqual({ tokens: { accessToken: 'a', refreshToken: 'r' }, person: identification.person })
  })

  it('sends the browser to Google through the pool, with the scopes of the settings, PKCE and the state', () => {
    const url = new URL(
      new CognitoHostedSignIn(settings, verifier).authorizationUrlOf({ state: 'st', codeChallenge: 'ch' })
    )

    expect(url.origin + url.pathname).toBe('https://pool.test/oauth2/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'client',
      redirect_uri: 'https://site.test/api/session/google/callback',
      identity_provider: 'Google',
      scope: 'openid email profile aws.cognito.signin.user.admin',
      state: 'st',
      code_challenge: 'ch',
      code_challenge_method: 'S256'
    })
  })

  it('refuses a code the pool does not take, and counts anything else as no answer', async () => {
    const hosted = new CognitoHostedSignIn(settings, verifier)

    answering(400, { error: 'invalid_grant' })
    await expect(hosted.exchange('c', 'v')).rejects.toMatchObject({ reason: 'credentials' })
    answering(400, { error: 'invalid_client' })
    await expect(hosted.exchange('c', 'v')).rejects.toThrow('gave no answer')
    answering(200, { access_token: 'a' })
    await expect(hosted.exchange('c', 'v')).rejects.toThrow('gave no answer')
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('not json', { status: 502 }))
    await expect(hosted.exchange('c', 'v')).rejects.toThrow('gave no answer')
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(hosted.exchange('c', 'v')).rejects.toThrow('gave no answer')
  })
})

describe('the settings of the sign-in with Google', () => {
  const pool = {
    COGNITO_USER_POOL_ID: 'eu-central-1_Pool1',
    COGNITO_CLIENT_ID: 'client',
    COGNITO_CLIENT_SECRET: 'secret',
    SESSIONS_KEY: 'k'.repeat(43)
  }

  it("is on with the pool's domain and the site's address, and off with neither", () => {
    expect(createIdentity(pool).federation).toBeNull()
    expect(createIdentity(NO_IDENTITY).federation).toBeNull()
    expect(
      createIdentity({ ...pool, COGNITO_DOMAIN: 'https://pool.test', SITE_URL: 'https://site.test' }).federation
    ).toBeInstanceOf(CognitoHostedSignIn)
  })

  it('names what is missing', () => {
    expect(() => createIdentity({ ...pool, COGNITO_DOMAIN: 'https://pool.test' })).toThrow(
      'SITE_URL: needed with COGNITO_DOMAIN'
    )
    expect(() => createIdentity({ ...pool, SITE_URL: 'https://site.test' })).toThrow(
      'COGNITO_DOMAIN: needed with SITE_URL'
    )
    expect(() =>
      createIdentity({ ...NO_IDENTITY, COGNITO_DOMAIN: 'https://pool.test', SITE_URL: 'https://site.test' })
    ).toThrow('COGNITO_DOMAIN: needed with the other values of the sign-in')
  })
})
