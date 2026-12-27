import { jest } from '@jest/globals'
import { createIdentity } from '../../src/accounts/index.js'
import type { FederatedIdentification, FederatedSignIn } from '../../src/accounts/application/federated-identity.js'
import { codeChallengeOf, GoogleSignIn } from '../../src/accounts/application/federated-sign-in.js'
import type { Identification } from '../../src/accounts/application/identity-provider.js'
import type { OpenedSession } from '../../src/accounts/application/sessions.js'
import { IDENTITY_REFUSAL, IdentityRefused } from '../../src/accounts/application/identity-provider.js'
import { USER_DEFAULTS, type User } from '../../src/accounts/domain/user.js'
import { CognitoHostedSignIn } from '../../src/accounts/infrastructure/cognito-hosted-sign-in.js'
import {
  type CookiesResponse,
  GOOGLE_FLOW_COOKIE,
  GoogleSignInController
} from '../../src/accounts/interfaces/google-sign-in.controller.js'
import { NO_IDENTITY } from '../support/accounts/no-identity.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

const identification: FederatedIdentification = {
  tokens: { accessToken: 'access', refreshToken: 'refresh' },
  person: { subject: 'sub-1', email: 'gail@example.com', language: null, emailConfirmed: true, googleOnly: true },
  signedInAt: new Date('2026-12-16T10:00:00Z')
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
    eraseAt: null,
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

interface Scripted {
  readonly federation?: FederatedSignIn | null
  readonly open?: (identification: Identification) => Promise<OpenedSession>
  /** Whose record points to the identity that Google brings back. */
  readonly holder?: string | null
  /** Whether that identity is what a password replaced. */
  readonly former?: boolean
  /** Who is signed in where the browser comes back. */
  readonly signedIn?: User | null
  /** Whether the sign-in is new enough for the session to keep it. */
  readonly fresh?: boolean
}

/** The sign-in and its routes over records the test scripts, with what they did at the provider and to the records. */
function googleOf({
  federation: pool = federation(),
  open = () => Promise.resolve(opened),
  holder = null,
  former = false,
  signedIn = null,
  fresh = true
}: Scripted = {}): {
  google: GoogleSignIn
  controller: GoogleSignInController
  did: string[]
  notifier: RecordingNotifier
} {
  const did: string[] = []
  const did1 = (what: string): Promise<void> => Promise.resolve(void did.push(what))
  const notifier = new RecordingNotifier()
  const google = new GoogleSignIn(
    pool,
    { open },
    {
      own: { deleteIdentity: (token) => did1(`delete ${token}`) },
      provider: { revoke: (token) => did1(`revoke ${token}`) }
    },
    {
      holderOf: () => Promise.resolve(holder),
      isFormer: () => Promise.resolve(former),
      change: (id, change) => did1(`change ${id} ${JSON.stringify(change)}`).then(() => opened.user)
    },
    notifier
  )
  return {
    google,
    controller: new GoogleSignInController(
      google,
      {
        userOf: () => Promise.resolve(signedIn),
        confirm: (secret, at) => did1(`confirm ${String(secret)} ${at.toISOString()}`).then(() => fresh)
      },
      { seen: () => Promise.resolve('mark') }
    ),
    did,
    notifier
  }
}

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
    const { google } = googleOf({ federation: null })

    expect(google.enabled).toBe(false)
    expect(google.start()).toBeNull()
    await expect(google.finish('code', 'verifier', 'en', undefined)).rejects.toThrow('no sign-in with Google')
  })

  it('sends a digest of a random verifier, and opens the session in the language the person began in when Google gives none', async () => {
    const open = jest.fn<(identification: Identification) => Promise<OpenedSession>>(() => Promise.resolve(opened))
    const { google } = googleOf({ open })
    const started = google.start()

    expect(google.enabled).toBe(true)
    expect(started?.url).toContain(`c=${codeChallengeOf(started?.codeVerifier ?? '')}`)
    expect(started?.state).not.toBe(google.start()?.state)
    await google.finish('code', 'verifier', 'en', 'A browser')
    expect(open.mock.calls[0]?.[0].person.language).toBe('en')
  })

  it('answers that the environment has no Google, and refuses to begin', () => {
    const { controller } = googleOf({ federation: null })

    expect(controller.methods()).toEqual({ google: false })
    expect(() => controller.start({}, response())).toThrow('no sign-in with Google')
  })

  it('takes only a path of this site and a language it speaks to come back to', () => {
    const { controller } = googleOf()
    const answer = response()
    controller.start({ locale: 'ja', next: 'https://elsewhere.test' }, answer)
    const value = answer.cookies[0]?.split(';')[0]?.split('=')[1] ?? ''

    expect(JSON.parse(Buffer.from(value, 'base64url').toString())).toMatchObject({ locale: 'uk', retried: false })
    expect(answer.cookies[0]).toContain('Path=/api/session/google; HttpOnly; Secure; SameSite=Lax')
  })

  it('goes back to the sign-in page for a cookie it cannot read, and for a code the pool does not take', async () => {
    const { controller } = googleOf({ federation: federation(() => Promise.reject(new Error('invalid_grant'))) })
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

  it('opens the session and goes where the person was going, in the language of the page it began on and not of their account (I-220)', async () => {
    const { controller } = googleOf()
    const answer = response()

    // The account of the person is in Ukrainian
    expect(await controller.finish({ state: 's', code: 'c' }, cookie(flow), answer)).toEqual({ url: '/en/app/bots' })
    expect(answer.cookies[0]).toMatch(/^session=the-secret; Expires=/)
    expect(answer.cookies[1]).toMatch(/^google_sign_in=; Max-Age=0/)

    const toTheCabinet = { ...flow, next: undefined }
    expect(
      await controller.finish({ state: 's', code: 'c' }, { headers: { cookie: flowCookie(toTheCabinet) } }, response())
    ).toEqual({
      url: '/en/app'
    })
    for (const locale of ['uk', 'de']) {
      expect(await controller.finish({ state: 's', code: 'c' }, cookie({ ...flow, locale }), response())).toEqual({
        url: `/${locale}/app/bots`
      })
    }
  })

  it('keeps the path a sign-in was begun for, and begins with no query at all', () => {
    const { controller } = googleOf()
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
    const { controller } = googleOf()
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

describe('a Google user that a password replaced, and was not deleted', () => {
  const flow = { state: 's', codeVerifier: 'v', locale: 'en', next: '/app/bots', retried: false }
  const answered = { state: 's', code: 'c' }
  const cookie = (value: object): { headers: { cookie: string } } => ({ headers: { cookie: flowCookie(value) } })

  it('is deleted at its sign-in, which begins again once to be linked to the account', async () => {
    const open = jest.fn<(identification: Identification) => Promise<OpenedSession>>()
    const { controller, did } = googleOf({ former: true, open })
    const answer = response()

    expect((await controller.finish(answered, cookie(flow), answer)).url).toMatch(/^https:\/\/pool\.test/)
    expect(did).toEqual(['delete access'])
    const value = answer.cookies[0]?.split(';')[0]?.split('=')[1] ?? ''
    expect(JSON.parse(Buffer.from(value, 'base64url').toString())).toMatchObject({ cleared: true, next: '/app/bots' })
    expect(await controller.finish(answered, cookie({ ...flow, cleared: true }), response())).toEqual({
      url: '/en/sign-in?notice=google-failed'
    })
    expect(open).not.toHaveBeenCalled()
  })

  it('tells the person to sign in with the password when the account has Google turned off', async () => {
    const { controller } = googleOf({
      open: () => Promise.reject(new IdentityRefused(IDENTITY_REFUSAL.GoogleUnlinked))
    })
    const answer = response()

    expect(await controller.finish(answered, cookie(flow), answer)).toEqual({
      url: '/en/sign-in?notice=google-unlinked'
    })
    expect(answer.cookies).toEqual([expect.stringMatching(/^google_sign_in=; Max-Age=0/)])
  })
})

describe('linking Google to a signed-in account', () => {
  const ANSWERED = { state: 's', code: 'c' }
  const flow = { state: 's', codeVerifier: 'v', locale: 'en', retried: false, link: true }
  const cookie = (value: object = flow): { headers: { cookie: string } } => ({
    headers: { cookie: `${flowCookie(value)}; session=the-secret` }
  })
  const of = (person: Partial<Identification['person']>): FederatedSignIn =>
    federation(() => Promise.resolve({ ...identification, person: { ...identification.person, ...person } }))
  const security = (notice: string): { url: string } => ({ url: `/en/app/settings/security?notice=${notice}` })

  it('keeps in its cookie that it links, and only for the word true', () => {
    const { controller } = googleOf()
    const answer = response()
    controller.start({ link: 'true' }, answer)
    controller.start({ link: 'yes' }, answer)
    const links = answer.cookies.map(
      (line) =>
        (JSON.parse(Buffer.from(line.split(';')[0]?.split('=')[1] ?? '', 'base64url').toString()) as { link: boolean })
          .link
    )

    expect(links).toEqual([true, false])
  })

  it('turns Google on for the account it signs in, ends the tokens and opens no session', async () => {
    const { controller, did, notifier } = googleOf({
      holder: opened.user.id,
      signedIn: opened.user,
      federation: of({ googleOnly: false })
    })
    const answer = response()

    expect(await controller.finish(ANSWERED, cookie(), answer)).toEqual(security('google-linked'))
    expect(notifier.told).toEqual([{ userId: opened.user.id, kind: 'security.google_linked' }])
    expect(did).toEqual(['revoke refresh', 'change u1 {"googleOff":false}'])
    expect(answer.cookies).toHaveLength(1)
  })

  it("changes nothing for another person's Google account", async () => {
    const { controller, did } = googleOf({ holder: 'u2', signedIn: opened.user })

    expect(await controller.finish(ANSWERED, cookie(), response())).toEqual(security('google-other-account'))
    expect(did).toEqual(['revoke refresh'])
  })

  it('deletes a Google user with no account here, and begins again once when the email is the same', async () => {
    const same = googleOf({ signedIn: opened.user, federation: of({ email: 'Gail@example.com' }) })
    expect((await same.controller.finish(ANSWERED, cookie(), response())).url).toMatch(/^https:\/\/pool\.test/)
    expect(await same.controller.finish(ANSWERED, cookie({ ...flow, cleared: true }), response())).toEqual(
      security('google-other-account')
    )
    expect(same.did).toEqual(['delete access', 'delete access'])

    const other = googleOf({ signedIn: opened.user, federation: of({ email: 'other@example.com' }) })
    expect(await other.controller.finish(ANSWERED, cookie(), response())).toEqual(security('google-other-account'))
    expect(other.did).toEqual(['delete access'])
  })

  it('goes back to the security page when no one is signed in any more, and when the pool refuses', async () => {
    const { controller, did } = googleOf({ holder: 'u1' })

    expect(await controller.finish(ANSWERED, cookie(), response())).toEqual(security('google-link-failed'))
    expect(await controller.finish({ state: 's' }, cookie(), response())).toEqual(security('google-link-failed'))
    expect(did).toEqual([])
  })
})

describe('confirming who is at a session by a new sign-in with Google', () => {
  const ANSWERED = { state: 's', code: 'c' }
  const flow = { state: 's', codeVerifier: 'v', locale: 'en', retried: false, confirm: true }
  const cookie = { headers: { cookie: `${flowCookie(flow)}; session=the-secret` } }
  const security = (notice: string): { url: string } => ({ url: `/en/app/settings/security?notice=${notice}` })

  it('keeps in its cookie that it confirms, and only for the word true', () => {
    const { controller } = googleOf()
    const answer = response()
    controller.start({ confirm: 'true' }, answer)
    controller.start({ confirm: 'yes' }, answer)

    expect(
      answer.cookies.map(
        (line) => JSON.parse(Buffer.from(line.split(';')[0]?.split('=')[1] ?? '', 'base64url').toString()) as object
      )
    ).toEqual([expect.objectContaining({ confirm: true }), expect.objectContaining({ confirm: false })])
  })

  it('keeps the time of the sign-in in the session of its user, ends the tokens and opens no session', async () => {
    const { controller, did } = googleOf({ holder: 'u1', signedIn: opened.user })
    const answer = response()

    expect(await controller.finish(ANSWERED, cookie, answer)).toEqual(security('google-confirmed'))
    expect(did).toEqual(['revoke refresh', 'confirm the-secret 2026-12-16T10:00:00.000Z'])
    expect(answer.cookies).toEqual([expect.stringMatching(/^google_sign_in=; Max-Age=0/)])
  })

  it('confirms nothing by another Google account, and deletes one that the choice has just made', async () => {
    const another = googleOf({ holder: 'u2', signedIn: opened.user })
    expect(await another.controller.finish(ANSWERED, cookie, response())).toEqual(security('google-not-confirmed'))
    expect(another.did).toEqual(['revoke refresh'])

    const made = googleOf({ signedIn: opened.user })
    expect(await made.controller.finish(ANSWERED, cookie, response())).toEqual(security('google-not-confirmed'))
    expect(made.did).toEqual(['delete access'])
  })

  it('confirms nothing by an old sign-in, by one of no known time, with no one signed in, or when the pool refuses', async () => {
    const old = googleOf({ holder: 'u1', signedIn: opened.user, fresh: false })
    expect(await old.controller.finish(ANSWERED, cookie, response())).toEqual(security('google-confirm-failed'))

    const timeless = googleOf({
      holder: 'u1',
      signedIn: opened.user,
      federation: federation(() => Promise.resolve({ ...identification, signedInAt: null }))
    })
    expect(await timeless.controller.finish(ANSWERED, cookie, response())).toEqual(security('google-confirm-failed'))
    expect(timeless.did).toEqual(['revoke refresh'])

    const nobody = googleOf({ holder: 'u1' })
    expect(await nobody.controller.finish(ANSWERED, cookie, response())).toEqual(security('google-confirm-failed'))
    expect(await nobody.controller.finish({ state: 's' }, cookie, response())).toEqual(
      security('google-confirm-failed')
    )
    expect(nobody.did).toEqual([])
  })
})

describe("the pool's pages behind the port", () => {
  const settings = {
    domain: 'https://pool.test',
    siteUrl: 'https://site.test',
    clientId: 'client',
    clientSecret: 'secret'
  }
  const verifier = {
    signInOf: () => Promise.resolve({ person: identification.person, signedInAt: identification.signedInAt })
  }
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
    expect(signedIn).toEqual({
      tokens: { accessToken: 'a', refreshToken: 'r' },
      person: identification.person,
      signedInAt: identification.signedInAt
    })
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
    // The site's address is the emails' too (16.7): alone it is no mistake, and no sign-in with Google
    expect(createIdentity({ ...pool, SITE_URL: 'https://site.test' }).federation).toBeNull()
    expect(() =>
      createIdentity({ ...NO_IDENTITY, COGNITO_DOMAIN: 'https://pool.test', SITE_URL: 'https://site.test' })
    ).toThrow('COGNITO_DOMAIN: needed with the other values of the sign-in')
  })
})

describe('a sign-in with Google that the provider had just linked to an account', () => {
  it('tells the account that Google is linked, and no other sign-in does', async () => {
    const linked = googleOf()
    await linked.google.finish('code', 'verifier', 'en', 'A browser', true)
    expect(linked.notifier.told).toEqual([{ userId: opened.user.id, kind: 'security.google_linked' }])

    const usual = googleOf()
    await usual.google.finish('code', 'verifier', 'en', 'A browser')
    expect(usual.notifier.told).toEqual([])
  })
})
