import { Writable } from 'node:stream'
import type { INestApplication } from '@nestjs/common'
import { accountSchema, apiErrorSchema } from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { createLogger, NestLogger } from '@quaerentor/modules/logging'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'
import { stubIdentity } from '../support/signed-in.js'

// The end-to-end spec of the sign-in (task 12.1): the API as it runs in production (its composition, the store, the SDK of Cognito), and
// the user pool as a stub server. Needs Docker.

const PASSWORD = 'correct horse battery staple'

describe('signing in through the API', () => {
  const cognito = new CognitoStub()
  const lines: string[] = []
  let app: INestApplication
  let database: Database
  let url: string
  let drop: () => Promise<void>

  interface Reply {
    readonly status: number
    readonly body: unknown
    readonly setCookie: string
  }

  async function call(method: string, path: string, cookie?: string, body?: unknown): Promise<Reply> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'user-agent': 'A browser',
        ...(cookie !== undefined && { cookie })
      },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return {
      status: response.status,
      body: await response.json(),
      setCookie: response.headers.get('set-cookie') ?? ''
    }
  }

  const signIn = (email: string, password = PASSWORD): Promise<Reply> =>
    call('POST', '/session', undefined, { email, password })
  const cookieOf = ({ setCookie }: Reply): string => setCookie.split(';')[0] ?? ''
  const codeOf = ({ status, body }: Reply): [number, string] => [status, apiErrorSchema.parse(body).code]

  beforeAll(async () => {
    await cognito.start()
    cognito.add({ email: 'ann@example.com', password: PASSWORD, locale: 'en' })
    cognito.add({ email: 'new@example.com', password: PASSWORD, confirmed: false })
    const test = await createTestDatabase('api_sign_in')
    database = test.database
    drop = test.drop
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        lines.push(chunk.toString())
        done()
      }
    })
    app = await createApp(
      { logger: new NestLogger(createLogger({ service: 'api', level: 'trace', destination })) },
      testServices({ database, identity: stubIdentity(cognito) })
    )
    await app.listen(0)
    url = await app.getUrl()
  })

  beforeEach(() => {
    cognito.accessTokenSeconds = 900
    cognito.failing = null
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it("makes the user's record at their first sign-in, lets them through by the cookie, and no one after they sign out", async () => {
    expect(codeOf(await call('GET', '/account'))).toEqual([401, 'unauthenticated'])

    const signedIn = await signIn('ann@example.com')
    const account = accountSchema.parse(signedIn.body)
    const cookie = cookieOf(signedIn)

    expect(account).toMatchObject({ email: 'ann@example.com', language: 'en', timeZone: 'Europe/Kyiv' })
    // The session's cookie, and beside it the mark of the device for its next sign-in
    expect(signedIn.setCookie).toMatch(
      /^session=[\w-]{43}; Expires=.+; Path=\/; HttpOnly; Secure; SameSite=Lax, device_[0-9a-f]{16}=[^;]+; Max-Age=34560000; Path=\/api\/session; HttpOnly; Secure; SameSite=Lax$/
    )
    expect((await call('GET', '/account', cookie)).body).toEqual(account)
    expect((await call('GET', '/bots', cookie)).status).toBe(200)
    expect(accountSchema.parse((await signIn('ann@example.com')).body).id).toBe(account.id)
    expect(await database.user.count()).toBe(1)

    const signedOut = await call('DELETE', '/session', cookie)
    expect(signedOut).toMatchObject({ status: 200, body: { signedOut: true } })
    expect(signedOut.setCookie).toContain('session=; Max-Age=0')
    expect(codeOf(await call('GET', '/account', cookie))).toEqual([401, 'unauthenticated'])
    expect((await call('DELETE', '/session')).status).toBe(200)
  })

  it('refreshes a session whose access token has expired, until the user pool ends it', async () => {
    cognito.accessTokenSeconds = -60
    const cookie = cookieOf(await signIn('ann@example.com'))
    cognito.accessTokenSeconds = 900
    cognito.calls.length = 0

    expect((await call('GET', '/account', cookie)).status).toBe(200)
    expect((await call('GET', '/account', cookie)).status).toBe(200)
    expect(cognito.calls).toEqual(['GetTokensFromRefreshToken'])

    cognito.accessTokenSeconds = -60
    const ended = cookieOf(await signIn('ann@example.com'))
    cognito.failing = 'NotAuthorizedException'
    expect(codeOf(await call('GET', '/account', ended))).toEqual([401, 'unauthenticated'])
  })

  it('refuses a wrong password and an unknown email alike, an unconfirmed one by its code, and a body that is no sign-in', async () => {
    expect(codeOf(await signIn('ann@example.com', 'wrong'))).toEqual([401, 'sign_in_refused'])
    expect(codeOf(await signIn('nobody@example.com'))).toEqual([401, 'sign_in_refused'])
    expect(codeOf(await signIn('new@example.com'))).toEqual([403, 'email_not_confirmed'])
    expect(codeOf(await signIn('not an email'))).toEqual([400, 'validation_failed'])
    cognito.failing = 'TooManyRequestsException'
    expect(codeOf(await signIn('ann@example.com'))).toEqual([429, 'too_many_attempts'])
  })

  it('answers 503 with a line of the log when the user pool gives no answer, and no line holds a password or a token', async () => {
    cognito.failing = 'ResourceNotFoundException'
    expect(codeOf(await signIn('ann@example.com'))).toEqual([503, 'identity_unavailable'])

    expect(lines.join('')).toContain('The identity provider gave no answer')
    expect(lines.join('')).not.toContain(PASSWORD)
    expect(lines.join('')).not.toMatch(/eyJ|session=/)
  })
})
