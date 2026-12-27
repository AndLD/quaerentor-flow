import { randomBytes } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import { accountSchema, apiErrorSchema } from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { createIdentity } from '@quaerentor/modules/accounts'
import {
  CognitoStub,
  googleIdOf,
  type PreSignUpEvent
} from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'

// The end-to-end spec of the sign-in with Google (task 12.12): the API as it runs, with the user pool's own pages and its stub of Google
// in the stub of Cognito. The linking by the real trigger is the trigger's own test (deploy/terraform/identity/pre-sign-up); here the
// stub's trigger does what it does to the pool. Needs Docker.

const SITE = 'http://site.test'
const CALLBACK = `${SITE}/api/session/google/callback`
const PASSWORD = 'correct horse battery staple'

describe('signing in with Google through the API', () => {
  const cognito = new CognitoStub()
  let app: INestApplication
  let database: Database
  let url: string
  let drop: () => Promise<void>

  /** The browser: it keeps the cookies the API sets, and follows nothing by itself. */
  class Browser {
    private readonly cookies = new Map<string, string>()

    async get(address: string): Promise<{ status: number; location: string }> {
      const response = await fetch(address, {
        redirect: 'manual',
        headers: { cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ') }
      })
      for (const line of response.headers.getSetCookie()) {
        const [pair = ''] = line.split(';')
        const [name = '', value = ''] = pair.split('=')
        if (value === '') this.cookies.delete(name)
        else this.cookies.set(name, value)
      }
      return { status: response.status, location: response.headers.get('location') ?? '' }
    }

    has(name: string): boolean {
      return this.cookies.has(name)
    }

    /** Begins at the API, chooses the Google account at the stub, and comes back to the API: where the API sends the browser then. */
    async signInWithGoogle(email: string, start = '/api/session/google?locale=en'): Promise<string> {
      let pool = await this.get(`${url}${start}`)
      for (;;) {
        expect(pool.status).toBe(302)
        const back = await chooseAtGoogle(pool.location, email)
        const answer = await this.get(`${url}${new URL(back).pathname}${new URL(back).search}`)
        if (!answer.location.startsWith(cognito.url)) return answer.location
        pool = answer
      }
    }

    async account(): Promise<{ status: number; id?: string; email?: string | null }> {
      const response = await fetch(`${url}/api/account`, {
        headers: { cookie: `session=${this.cookies.get('session') ?? ''}` }
      })
      if (response.status !== 200) return { status: response.status }
      const { id, email } = accountSchema.parse(await response.json())
      return { status: 200, id, email }
    }
  }

  /** The stub of Google's page of accounts: the person writes their email, and the pool sends the browser back with a code or an error. */
  async function chooseAtGoogle(authorize: string, email: string): Promise<string> {
    const page = await (await fetch(authorize)).text()
    const request = /name="request" value="([^"]+)"/.exec(page)?.[1] ?? ''
    const chosen = await fetch(`${cognito.url}/stub-google`, {
      method: 'POST',
      body: new URLSearchParams({ request, email, verified: 'on' }),
      redirect: 'manual'
    })
    return chosen.headers.get('location') ?? ''
  }

  beforeAll(async () => {
    await cognito.start()
    cognito.callbackUrls.push(CALLBACK)
    const test = await createTestDatabase('api_google_sign_in')
    database = test.database
    drop = test.drop
    const identity = createIdentity({
      COGNITO_USER_POOL_ID: cognito.userPoolId,
      COGNITO_CLIENT_ID: cognito.clientId,
      COGNITO_CLIENT_SECRET: cognito.clientSecret,
      COGNITO_ENDPOINT: cognito.url,
      COGNITO_DOMAIN: cognito.url,
      SITE_URL: SITE,
      SESSIONS_KEY: randomBytes(32).toString('base64url')
    })
    app = await createApp({ logger: false }, testServices({ database, identity }))
    await app.listen(0)
    url = await app.getUrl()
  })

  beforeEach(() => {
    cognito.preSignUp = null
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('tells the pages that this environment signs in with Google', async () => {
    expect(await (await fetch(`${url}/api/session/methods`)).json()).toEqual({ google: true })
  })

  it('sends the browser to Google through the pool, asking for the scope of the settings, with PKCE and a state', async () => {
    const browser = new Browser()
    const { status, location } = await browser.get(`${url}/api/session/google?locale=en&next=/app/settings`)
    const query = new URL(location).searchParams

    expect(status).toBe(302)
    expect(location.startsWith(`${cognito.url}/oauth2/authorize?`)).toBe(true)
    expect(query.get('scope')?.split(' ')).toEqual(['openid', 'email', 'profile', 'aws.cognito.signin.user.admin'])
    expect(query.get('identity_provider')).toBe('Google')
    expect(query.get('redirect_uri')).toBe(CALLBACK)
    expect(query.get('code_challenge_method')).toBe('S256')
    expect(query.get('state')).toMatch(/^[\w-]{43}$/)
    expect(browser.has('google_sign_in')).toBe(true)
  })

  it('makes a new Google user in the language they began in, lands them where they were going in the language of the page, the same user every time', async () => {
    const browser = new Browser()

    expect(await browser.signInWithGoogle('gail@example.com', '/api/session/google?locale=en&next=/app/settings')).toBe(
      '/en/app/settings'
    )
    const first = await browser.account()
    expect(first).toMatchObject({ status: 200, email: 'gail@example.com' })
    expect(browser.has('google_sign_in')).toBe(false)

    const again = new Browser()
    expect(
      await again.signInWithGoogle('gail@example.com', '/api/session/google?locale=uk&next=//elsewhere.test')
    ).toBe('/uk/app')
    expect((await again.account()).id).toBe(first.id)
  })

  it('signs a password user in with Google as themselves, once the trigger has linked them, by beginning again once', async () => {
    const own = cognito.add({ email: 'pat@example.com', password: PASSWORD })
    const byPassword = await fetch(`${url}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'pat@example.com', password: PASSWORD })
    })
    const { id } = accountSchema.parse(await byPassword.json())
    cognito.preSignUp = (event: PreSignUpEvent) => {
      own.linkedGoogleIds.push(event.userName.slice('Google_'.length))
      return Promise.resolve()
    }
    const browser = new Browser()

    // The account of the person is in Ukrainian, and the page that the sign-in began on is in English (I-220)
    expect(await browser.signInWithGoogle('pat@example.com')).toBe('/en/app')
    expect(await browser.account()).toMatchObject({ status: 200, id })
    expect(own.linkedGoogleIds).toEqual([googleIdOf('pat@example.com')])
    expect(await database.user.count({ where: { email: 'pat@example.com' } })).toBe(1)
  })

  it('goes back to the sign-in page when the pool refuses the sign-in, and begins again only once', async () => {
    cognito.preSignUp = () => Promise.reject(new Error('Google has not verified this email'))
    expect(await new Browser().signInWithGoogle('rex@example.com')).toBe('/en/sign-in?notice=google-failed')

    // The pool says "just linked" again after the second try: the person is told, not sent round
    cognito.preSignUp = (event: PreSignUpEvent) => {
      cognito.add({ email: 'loop@example.com' }).linkedGoogleIds.push(event.userName.slice('Google_'.length))
      return Promise.resolve()
    }
    const browser = new Browser()
    const first = await browser.get(`${url}/api/session/google`)
    const back = await chooseAtGoogle(first.location, 'loop@example.com')
    cognito.people.splice(
      cognito.people.findIndex(({ email }) => email === 'loop@example.com'),
      1
    )
    const again = await browser.get(`${url}${new URL(back).pathname}${new URL(back).search}`)
    const backAgain = await chooseAtGoogle(again.location, 'loop@example.com')
    cognito.people.splice(
      cognito.people.findIndex(({ email }) => email === 'loop@example.com'),
      1
    )
    expect((await browser.get(`${url}${new URL(backAgain).pathname}${new URL(backAgain).search}`)).location).toBe(
      '/uk/sign-in?notice=google-failed'
    )
  })

  it('takes no answer that is not the one to its own request', async () => {
    const stranger = new Browser()
    expect((await stranger.get(`${url}/api/session/google/callback?code=a-code&state=a-state`)).location).toBe(
      '/uk/sign-in?notice=google-failed'
    )

    const browser = new Browser()
    const { location } = await browser.get(`${url}/api/session/google`)
    const back = new URL(await chooseAtGoogle(location, 'sam@example.com'))
    back.searchParams.set('state', 'another-state')
    expect((await browser.get(`${url}${back.pathname}${back.search}`)).location).toBe(
      '/uk/sign-in?notice=google-failed'
    )
    expect((await browser.account()).status).toBe(401)
  })

  it('refuses a password for an email that a Google account holds, as an email that has an account', async () => {
    cognito.preSignUp = () => Promise.reject(new Error('This email signs in with Google'))
    const response = await fetch(`${url}/api/sign-up`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'gwen@example.com', password: PASSWORD, language: 'en', acceptsTerms: true })
    })

    expect(response.status).toBe(409)
    expect(apiErrorSchema.parse(await response.json()).code).toBe('email_taken')
  })
})
