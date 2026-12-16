import { randomBytes } from 'node:crypto'
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider'
import type { INestApplication } from '@nestjs/common'
import { accountSchema, accountSecuritySchema, apiErrorSchema, authenticatorSecretSchema } from '@quaerentor/contracts'
import { createIdentity } from '@quaerentor/modules/accounts'
import type { Database } from '@quaerentor/modules/database'
import {
  CognitoStub,
  type PreSignUpEvent,
  STUB_AUTHENTICATOR_CODE,
  STUB_CODE
} from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'

// The end-to-end spec of the ways an account signs in (task 12.17): the authenticator app, a password added to an account made with Google
// with a failure at each of its steps, and Google turned off and on. The pool is the stub of Cognito with its real pre-sign-up trigger.
// Needs Docker.

const SITE = 'http://site.test'
const PASSWORD = 'correct horse battery staple'
const SECURITY_PAGE = '/app/settings/security'

// The trigger is the pool's, not a package: its path is no literal, so that TypeScript asks for no types of it
const TRIGGER = new URL('../../../../deploy/terraform/identity/pre-sign-up/index.mjs', import.meta.url).href

interface Trigger {
  readonly preSignUpWith: (client: CognitoIdentityProviderClient) => (event: PreSignUpEvent) => Promise<unknown>
}

describe('the ways an account signs in, through the API', () => {
  const cognito = new CognitoStub()
  let app: INestApplication
  let database: Database
  let url: string
  let drop: () => Promise<void>

  /** A browser: it keeps the cookies the API sets for their paths, and follows nothing by itself. */
  class Browser {
    private readonly cookies = new Map<string, string>()

    async call(method: string, path: string, body?: unknown): Promise<Response> {
      const response = await fetch(`${url}/api${path}`, {
        method,
        redirect: 'manual',
        headers: {
          'content-type': 'application/json',
          cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ')
        },
        ...(body !== undefined && { body: JSON.stringify(body) })
      })
      for (const line of response.headers.getSetCookie()) {
        const [pair = ''] = line.split(';')
        const name = pair.slice(0, pair.indexOf('='))
        const value = pair.slice(name.length + 1)
        if (value === '') this.cookies.delete(name)
        else this.cookies.set(name, value)
      }
      return response
    }

    /** Passes through the pool and the stub of Google with the account of this email: where the API sends the browser at the end. */
    async google(email: string, query = 'locale=en'): Promise<string> {
      let location = (await this.call('GET', `/session/google?${query}`)).headers.get('location') ?? ''
      while (location.startsWith(cognito.url)) {
        const page = await (await fetch(location)).text()
        const request = /name="request" value="([^"]+)"/.exec(page)?.[1] ?? ''
        const chosen = await fetch(`${cognito.url}/stub-google`, {
          method: 'POST',
          body: new URLSearchParams({ request, email, verified: 'on' }),
          redirect: 'manual'
        })
        const back = new URL(chosen.headers.get('location') ?? '')
        const answer = await this.call('GET', `${back.pathname.replace('/api', '')}${back.search}`)
        location = answer.headers.get('location') ?? ''
      }
      return location
    }

    /** Signs in with the Google account of this email again, to confirm who is at the session. */
    confirm(email: string): Promise<string> {
      return this.google(email, 'locale=en&confirm=true')
    }

    signIn(email: string, password = PASSWORD): Promise<Response> {
      return this.call('POST', '/session', { email, password })
    }

    async accountId(): Promise<string | number> {
      const response = await this.call('GET', '/account')
      return response.status === 200 ? accountSchema.parse(await response.json()).id : response.status
    }

    async security(): Promise<unknown> {
      return accountSecuritySchema.parse(await (await this.call('GET', '/account/security')).json())
    }
  }

  const codeOf = async (response: Response): Promise<[number, string]> => [
    response.status,
    apiErrorSchema.parse(await response.json()).code
  ]

  beforeAll(async () => {
    await cognito.start()
    cognito.callbackUrls.push(`${SITE}/api/session/google/callback`)
    const { preSignUpWith } = (await import(TRIGGER)) as Trigger
    cognito.preSignUp = preSignUpWith(
      new CognitoIdentityProviderClient({
        region: 'eu-central-1',
        endpoint: cognito.url,
        credentials: { accessKeyId: 'stub', secretAccessKey: 'stub' }
      })
    )
    const test = await createTestDatabase('api_sign_in_methods')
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

  afterEach(() => {
    cognito.refusing.clear()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('asks for the code of an authenticator app at the sign-in once it is turned on, until it is turned off', async () => {
    cognito.add({ email: 'ann@example.com', password: PASSWORD })
    const ann = new Browser()
    await ann.signIn('ann@example.com')
    const id = await ann.accountId()

    expect(await codeOf(await ann.call('POST', '/account/authenticator', { password: 'wrong' }))).toEqual([
      422,
      'current_password_refused'
    ])
    const started = await ann.call('POST', '/account/authenticator', { password: PASSWORD })
    expect(authenticatorSecretSchema.parse(await started.json()).secret).not.toBe('')
    const confirm = (code: string): Promise<Response> => ann.call('POST', '/account/authenticator/confirm', { code })
    expect(await codeOf(await confirm('000000'))).toEqual([422, 'code_refused'])
    expect((await confirm(STUB_AUTHENTICATOR_CODE)).status).toBe(200)
    expect(await ann.security()).toMatchObject({ authenticator: true })

    const again = new Browser()
    expect(await codeOf(await again.signIn('ann@example.com'))).toEqual([403, 'second_factor_needed'])
    expect(await again.accountId()).toBe(401)
    const complete = (code: string): Promise<Response> => again.call('POST', '/session/second-factor', { code })
    expect(await codeOf(await complete('000000'))).toEqual([422, 'code_refused'])
    expect((await complete(STUB_AUTHENTICATOR_CODE)).status).toBe(200)
    expect(await again.accountId()).toBe(id)
    expect(await codeOf(await complete(STUB_AUTHENTICATOR_CODE))).toEqual([401, 'sign_in_expired'])

    expect((await ann.call('POST', '/account/authenticator/off', { password: PASSWORD })).status).toBe(200)
    expect((await new Browser().signIn('ann@example.com')).status).toBe(200)
  })

  it('refuses Google to an account that unlinked it, ends its tokens, and takes it back by a linking', async () => {
    cognito.add({ email: 'bob@example.com', password: PASSWORD })
    const bob = new Browser()
    await bob.signIn('bob@example.com')
    const id = await bob.accountId()
    expect(await bob.security()).toEqual({
      password: true,
      passwordAllowed: false,
      google: { available: true, linked: false },
      authenticator: false
    })
    expect(await bob.google('bob@example.com', 'locale=en&link=true')).toBe(`/en${SECURITY_PAGE}?notice=google-linked`)
    expect(await bob.security()).toMatchObject({ google: { linked: true } })

    const elsewhere = new Browser()
    await elsewhere.google('bob@example.com')
    expect(await elsewhere.accountId()).toBe(id)
    expect((await bob.call('DELETE', '/account/sign-in-methods/google')).status).toBe(200)
    expect(await elsewhere.accountId()).toBe(401)
    expect(await bob.security()).toMatchObject({ google: { linked: false } })

    cognito.calls.length = 0
    expect(await elsewhere.google('bob@example.com')).toBe('/en/sign-in?notice=google-unlinked')
    expect(await elsewhere.accountId()).toBe(401)
    expect(cognito.calls).toContain('RevokeToken')
    // The link stays at the pool, so linking again is one sign-in with Google
    expect(await bob.google('bob@example.com', 'locale=en&link=true')).toBe(`/en${SECURITY_PAGE}?notice=google-linked`)
    expect(await elsewhere.google('bob@example.com')).toBe('/uk/app')
    expect(await elsewhere.accountId()).toBe(id)
  })

  it("keeps an email changed in the settings through a sign-in with the old email's Google, linked and unlinked", async () => {
    const person = cognito.add({ email: 'old-eve@example.com', password: PASSWORD })
    const eve = new Browser()
    await eve.signIn('old-eve@example.com')
    const id = await eve.accountId()
    await eve.google('old-eve@example.com', 'locale=en&link=true')
    await eve.call('POST', '/account/email', { email: 'new-eve@example.com', password: PASSWORD })
    expect((await eve.call('POST', '/account/email/confirm', { code: STUB_CODE })).status).toBe(200)
    const emails = async (): Promise<unknown[]> => [
      person.email,
      accountSchema.parse(await (await eve.call('GET', '/account')).json()).email
    ]

    const linked = new Browser()
    expect(await linked.google('old-eve@example.com')).toBe('/uk/app')
    expect(await linked.accountId()).toBe(id)
    expect(await emails()).toEqual(['new-eve@example.com', 'new-eve@example.com'])

    await eve.call('DELETE', '/account/sign-in-methods/google')
    expect(await linked.google('old-eve@example.com')).toBe('/en/sign-in?notice=google-unlinked')
    expect(await emails()).toEqual(['new-eve@example.com', 'new-eve@example.com'])

    // The code of a reset goes to the changed email: the old one names no account
    const reset = (email: string): Promise<Response> =>
      new Browser().call('POST', '/password/reset', { email, code: STUB_CODE, password: 'another good password' })
    expect(await codeOf(await reset('old-eve@example.com'))).toEqual([422, 'code_refused'])
    expect(person.password).toBe(PASSWORD)
    expect((await reset('new-eve@example.com')).status).toBe(200)
    expect(person.password).toBe('another good password')
  })

  it('links no Google account of another email, and leaves nothing of the wrong choice behind', async () => {
    cognito.add({ email: 'cid@example.com', password: PASSWORD })
    const cid = new Browser()
    await cid.signIn('cid@example.com')

    expect(await cid.google('not-cid@example.com', 'locale=en&link=true')).toBe(
      `/en${SECURITY_PAGE}?notice=google-other-account`
    )
    expect(cognito.people.some(({ email }) => email === 'not-cid@example.com')).toBe(false)
    expect(await database.user.count({ where: { email: 'not-cid@example.com' } })).toBe(0)
    expect(await cid.security()).toMatchObject({ google: { linked: false } })
  })

  it('never turns off the only way in, and adds a password to an account made with Google, the same account', async () => {
    const dee = new Browser()
    await dee.google('dee@example.com')
    const elsewhere = new Browser()
    await elsewhere.google('dee@example.com')
    const id = await dee.accountId()
    expect(await codeOf(await dee.call('DELETE', '/account/sign-in-methods/google'))).toEqual([
      409,
      'last_sign_in_method'
    ])

    expect(await dee.confirm('dee@example.com')).toBe(`/en${SECURITY_PAGE}?notice=google-confirmed`)
    const added = await dee.call('POST', '/account/sign-in-methods/password', { password: PASSWORD })
    expect(added.status).toBe(200)

    expect(await dee.accountId()).toBe(id)
    expect(await elsewhere.accountId()).toBe(401)
    const byPassword = new Browser()
    expect((await byPassword.signIn('dee@example.com')).status).toBe(200)
    expect(await byPassword.accountId()).toBe(id)
    expect(await elsewhere.google('dee@example.com')).toBe('/en/app')
    expect(await elsewhere.accountId()).toBe(id)
    expect(await dee.security()).toMatchObject({ password: true, google: { linked: true } })
    expect(cognito.people.filter(({ email }) => email === 'dee@example.com')).toHaveLength(1)
    expect(await codeOf(await dee.call('POST', '/account/sign-in-methods/password', { password: PASSWORD }))).toEqual([
      409,
      'password_exists'
    ])
  })

  it('adds no password for the session alone, for another Google account, or for a sign-in that is not new', async () => {
    const ivy = new Browser()
    await ivy.google('ivy@example.com')
    const add = (): Promise<Response> => ivy.call('POST', '/account/sign-in-methods/password', { password: PASSWORD })
    const needed = [403, 'google_confirmation_needed']
    expect(await ivy.security()).toMatchObject({ password: false, passwordAllowed: false })
    expect(await codeOf(await add())).toEqual(needed)

    // Another Google account, which had no account here and has none after, and one that is another user's
    await new Browser().google('jay@example.com')
    for (const other of ['not-ivy@example.com', 'jay@example.com']) {
      expect(await ivy.confirm(other)).toBe(`/en${SECURITY_PAGE}?notice=google-not-confirmed`)
      expect(await codeOf(await add())).toEqual(needed)
    }
    expect(cognito.people.some(({ email }) => email === 'not-ivy@example.com')).toBe(false)

    cognito.googleSignInAge = 6 * 60
    expect(await ivy.confirm('ivy@example.com')).toBe(`/en${SECURITY_PAGE}?notice=google-confirm-failed`)
    expect(await codeOf(await add())).toEqual(needed)
    cognito.googleSignInAge = 0

    // A confirmation grows old in the session too, and is of this session only
    expect(await ivy.confirm('ivy@example.com')).toBe(`/en${SECURITY_PAGE}?notice=google-confirmed`)
    expect(await ivy.security()).toMatchObject({ passwordAllowed: true })
    const elsewhere = new Browser()
    await elsewhere.google('ivy@example.com')
    expect(await elsewhere.security()).toMatchObject({ passwordAllowed: false })
    await database.session.updateMany({
      where: { googleConfirmedAt: { not: null } },
      data: { googleConfirmedAt: new Date(Date.now() - 6 * 60 * 1000) }
    })
    expect(await ivy.security()).toMatchObject({ passwordAllowed: false })
    expect(await codeOf(await add())).toEqual(needed)

    await ivy.confirm('ivy@example.com')
    expect((await add()).status).toBe(200)
    expect(await ivy.security()).toMatchObject({ password: true, passwordAllowed: false })
  })

  describe('a password whose adding was cut', () => {
    const addTo = (browser: Browser, password = PASSWORD): Promise<Response> =>
      browser.call('POST', '/account/sign-in-methods/password', { password })

    /** An account made with Google whose adding of a password fails at one call of the pool. */
    async function cutAt(call: string, email: string): Promise<{ browser: Browser; id: string | number }> {
      const browser = new Browser()
      await browser.google(email)
      const id = await browser.accountId()
      await browser.confirm(email)
      cognito.refusing.set(call, 'InternalErrorException')
      await addTo(browser)
      cognito.refusing.clear()
      return { browser, id }
    }

    const recordsOf = (email: string): Promise<number> => database.user.count({ where: { email } })

    it('before anything was made: the session goes on, and a retry adds it', async () => {
      const { browser, id } = await cutAt('SignUp', 'eve@example.com')

      expect(await browser.accountId()).toBe(id)
      expect((await addTo(browser)).status).toBe(200)
      expect(await browser.accountId()).toBe(id)
      expect(await recordsOf('eve@example.com')).toBe(1)
    })

    it('after the password was made: Google, the password and a retry all reach the same account', async () => {
      const { browser, id } = await cutAt('InitiateAuth', 'fay@example.com')
      expect(await browser.accountId()).toBe(id)
      const byGoogle = new Browser()
      expect(await byGoogle.google('fay@example.com')).toBe('/en/app')
      expect(await byGoogle.accountId()).toBe(id)

      expect(await codeOf(await addTo(browser, 'another long password'))).toEqual([409, 'password_exists'])
      expect((await addTo(browser)).status).toBe(200)

      expect(await browser.accountId()).toBe(id)
      expect(await recordsOf('fay@example.com')).toBe(1)
    })

    it('after the password was made, and the person comes back with the password first', async () => {
      const { id } = await cutAt('InitiateAuth', 'gus@example.com')
      const byPassword = new Browser()
      expect((await byPassword.signIn('gus@example.com')).status).toBe(200)

      expect(await byPassword.accountId()).toBe(id)
      const byGoogle = new Browser()
      expect(await byGoogle.google('gus@example.com')).toBe('/en/app')
      expect(await byGoogle.accountId()).toBe(id)
      expect(await byPassword.accountId()).toBe(id)
      expect(await recordsOf('gus@example.com')).toBe(1)
    })

    it('before the Google user was deleted: the next sign-in with Google deletes it, and is the same account', async () => {
      const { browser, id } = await cutAt('DeleteUser', 'hal@example.com')
      expect(await browser.accountId()).toBe(id)
      expect(cognito.people.filter(({ email }) => email === 'hal@example.com')).toHaveLength(2)

      const byGoogle = new Browser()
      expect(await byGoogle.google('hal@example.com')).toBe('/en/app')

      expect(await byGoogle.accountId()).toBe(id)
      expect(await browser.accountId()).toBe(id)
      expect(cognito.people.filter(({ email }) => email === 'hal@example.com')).toHaveLength(1)
      expect(await recordsOf('hal@example.com')).toBe(1)
    })
  })
})
