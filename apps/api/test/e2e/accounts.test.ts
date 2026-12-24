import { Writable } from 'node:stream'
import type { INestApplication } from '@nestjs/common'
import { accountSchema, apiErrorSchema } from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { createLogger, NestLogger } from '@quaerentor/modules/logging'
import { CognitoStub, STUB_CODE } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'
import { stubIdentity } from '../support/signed-in.js'

// The end-to-end spec of the sign-up and of the reset of a password (task 12.2): the API as it runs in production, and the user pool as a
// stub server. Needs Docker.

const PASSWORD = 'correct horse battery staple'
const NEW_PASSWORD = 'a much newer password'
const WRONG_CODE = '654321'

describe('making an account and mending its password through the API', () => {
  const cognito = new CognitoStub()
  const lines: string[] = []
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>

  interface Reply {
    readonly status: number
    readonly body: unknown
  }

  async function post(path: string, body: unknown): Promise<Reply> {
    const response = await fetch(`${url}/api${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
    return { status: response.status, body: await response.json() }
  }

  const codeOf = ({ status, body }: Reply): [number, string] => [status, apiErrorSchema.parse(body).code]
  const signUp = (email: string, extra: object = {}): Promise<Reply> =>
    post('/sign-up', { email, password: PASSWORD, language: 'en', acceptsTerms: true, ...extra })
  const signIn = (email: string, password = PASSWORD): Promise<Reply> => post('/session', { email, password })

  beforeAll(async () => {
    await cognito.start()
    const test = await createTestDatabase('api_accounts')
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
    cognito.failing = null
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('makes an account, confirms its email, and signs the person in, in the language they chose', async () => {
    expect(await signUp('new@example.com', { language: 'uk' })).toEqual({ status: 200, body: { sent: true } })
    expect(codeOf(await signIn('new@example.com'))).toEqual([403, 'email_not_confirmed'])
    expect(await post('/sign-up/resend', { email: 'new@example.com' })).toEqual({ status: 200, body: { sent: true } })
    expect(codeOf(await post('/sign-up/confirm', { email: 'new@example.com', code: WRONG_CODE }))).toEqual([
      422,
      'code_refused'
    ])

    expect(await post('/sign-up/confirm', { email: 'new@example.com', code: ` ${STUB_CODE} ` })).toEqual({
      status: 200,
      body: { confirmed: true }
    })
    const signedIn = await signIn('new@example.com')

    expect(accountSchema.parse(signedIn.body)).toMatchObject({ email: 'new@example.com', language: 'uk' })
    expect(codeOf(await post('/sign-up/confirm', { email: 'new@example.com', code: STUB_CODE }))).toEqual([
      422,
      'code_refused'
    ])
  })

  it('keeps the password of the first sign-up while the email waits for its code, and gives a second one nothing (I-183)', async () => {
    const SECOND = 'the second password chosen'
    expect(await signUp(' twice@example.com ')).toEqual({ status: 200, body: { sent: true } })

    // Whoever signs up second, in another case or with another password, is told that the email is taken, as anyone is
    expect(codeOf(await signUp('Twice@Example.com', { password: SECOND }))).toEqual([409, 'email_taken'])
    // A reset asks for a code that an account without a confirmed email never gets: the code of the sign-up resets nothing
    expect(await post('/password/forgot', { email: 'twice@example.com' })).toEqual({
      status: 200,
      body: { sent: true }
    })
    expect(
      codeOf(await post('/password/reset', { email: 'twice@example.com', code: STUB_CODE, password: SECOND }))
    ).toEqual([422, 'code_refused'])

    expect(await post('/sign-up/confirm', { email: 'TWICE@example.com', code: STUB_CODE })).toEqual({
      status: 200,
      body: { confirmed: true }
    })
    expect(codeOf(await signIn('twice@example.com', SECOND))).toEqual([401, 'sign_in_refused'])
    expect(accountSchema.parse((await signIn('twice@example.com')).body)).toMatchObject({ email: 'twice@example.com' })

    // The reset after the confirmation does give the person the password they want
    await post('/password/forgot', { email: 'twice@example.com' })
    await post('/password/reset', { email: 'twice@example.com', code: STUB_CODE, password: SECOND })
    expect(accountSchema.parse((await signIn('twice@example.com', SECOND)).body)).toMatchObject({
      email: 'twice@example.com'
    })
  })

  it('refuses a sign-up by its reason: a taken email, a weak password, a body that is none', async () => {
    cognito.add({ email: 'ann@example.com' })

    expect(codeOf(await signUp('ann@example.com'))).toEqual([409, 'email_taken'])
    expect(codeOf(await signUp('other@example.com', { password: 'short' }))).toEqual([400, 'validation_failed'])
    expect(codeOf(await signUp('other@example.com', { acceptsTerms: false }))).toEqual([400, 'validation_failed'])
  })

  it('answers a password that the pool itself refuses by its code', async () => {
    cognito.failing = 'InvalidPasswordException'

    expect(codeOf(await signUp('other@example.com'))).toEqual([422, 'password_refused'])
    expect(
      codeOf(await post('/password/reset', { email: 'ann@example.com', code: STUB_CODE, password: NEW_PASSWORD }))
    ).toEqual([422, 'password_refused'])
  })

  it('sets a new password with the code of an email, and the old one is no more', async () => {
    cognito.add({ email: 'olena@example.com', password: PASSWORD })

    expect(await post('/password/forgot', { email: 'olena@example.com' })).toEqual({
      status: 200,
      body: { sent: true }
    })
    expect(
      codeOf(await post('/password/reset', { email: 'olena@example.com', code: WRONG_CODE, password: NEW_PASSWORD }))
    ).toEqual([422, 'code_refused'])
    expect(
      await post('/password/reset', { email: 'olena@example.com', code: STUB_CODE, password: NEW_PASSWORD })
    ).toEqual({ status: 200, body: { changed: true } })

    expect(codeOf(await signIn('olena@example.com'))).toEqual([401, 'sign_in_refused'])
    expect((await signIn('olena@example.com', NEW_PASSWORD)).status).toBe(200)
  })

  it('reveals nothing of who has an account when a code is asked for', async () => {
    cognito.add({ email: 'ann@example.com' })

    for (const path of ['/sign-up/resend', '/password/forgot']) {
      const known = await post(path, { email: 'ann@example.com' })
      const unknown = await post(path, { email: 'nobody@example.com' })
      expect([known, unknown]).toEqual([
        { status: 200, body: { sent: true } },
        { status: 200, body: { sent: true } }
      ])
    }
    expect(
      codeOf(await post('/password/reset', { email: 'nobody@example.com', code: STUB_CODE, password: NEW_PASSWORD }))
    ).toEqual([422, 'code_refused'])
  })

  it('answers too many attempts and no answer by their codes', async () => {
    cognito.failing = 'LimitExceededException'
    expect(codeOf(await signUp('limit@example.com'))).toEqual([429, 'too_many_attempts'])
    expect(codeOf(await post('/password/forgot', { email: 'limit@example.com' }))).toEqual([429, 'too_many_attempts'])
    cognito.failing = 'ResourceNotFoundException'
    expect(codeOf(await post('/sign-up/resend', { email: 'limit@example.com' }))).toEqual([503, 'identity_unavailable'])
  })

  it('has no line of the log with a password or a code', async () => {
    const written = lines.join('')

    expect(written).toContain('The identity provider gave no answer')
    for (const secret of [PASSWORD, NEW_PASSWORD, STUB_CODE, WRONG_CODE]) expect(written).not.toContain(secret)
    expect(await database.user.count()).toBe(3)
  })
})
