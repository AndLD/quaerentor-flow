import { Writable } from 'node:stream'
import type { INestApplication } from '@nestjs/common'
import { accountSchema, apiErrorSchema } from '@quaerentor/contracts'
import { createFileStorage } from '@quaerentor/modules/accounts'
import type { Database } from '@quaerentor/modules/database'
import { createLogger, NestLogger } from '@quaerentor/modules/logging'
import { CognitoStub, STUB_CODE } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { JPEG, JPEG_BASE64 } from '../../../../packages/modules/test/support/accounts/jpeg.js'
import { S3Stub } from '../../../../packages/modules/test/support/accounts/s3-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity } from '../support/signed-in.js'

// The end-to-end spec of the profile and the settings (task 12.3): the API as it runs in production, the user pool and the bucket as stub
// servers. Needs Docker.

const PASSWORD = 'correct horse battery staple'
const NEW_PASSWORD = 'a much newer password'
/** The password the stub gives the people a test adds without one. */
const STUB_PASSWORD = 'a-good-password'
const WRONG_CODE = '654321'
const AVATAR_PATH = /^\/api\/files\/avatars\/[0-9a-f-]{36}\.jpg$/

describe('the profile and the settings through the API', () => {
  const cognito = new CognitoStub()
  const bucket = new S3Stub()
  const lines: string[] = []
  let app: INestApplication
  let unstored: INestApplication
  let url: string
  let unstoredUrl: string
  let database: Database
  let drop: () => Promise<void>

  interface Reply {
    readonly status: number
    readonly body: unknown
    readonly headers: Headers
  }

  async function call(method: string, path: string, cookie?: string, body?: unknown, at = url): Promise<Reply> {
    const response = await fetch(`${at}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie !== undefined && { cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const isJson = response.headers.get('content-type')?.startsWith('application/json') === true
    return {
      status: response.status,
      body: isJson ? await response.json() : await response.arrayBuffer(),
      headers: response.headers
    }
  }

  const codeOf = ({ status, body }: Reply): [number, string] => [status, apiErrorSchema.parse(body).code]
  const accountOf = ({ body }: Reply): ReturnType<typeof accountSchema.parse> => accountSchema.parse(body)

  async function person(email: string): Promise<{ cookie: string; id: string; email: string }> {
    const { cookie, id } = await signedIn(url, cognito, email)
    return { cookie, id, email }
  }

  const logger = (): NestLogger => {
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        lines.push(chunk.toString())
        done()
      }
    })
    return new NestLogger(createLogger({ service: 'api', level: 'trace', destination }))
  }

  beforeAll(async () => {
    await cognito.start()
    await bucket.start()
    const test = await createTestDatabase('api_settings')
    database = test.database
    drop = test.drop
    const files = createFileStorage({
      FILES_ENDPOINT: bucket.url,
      FILES_REGION: bucket.region,
      FILES_BUCKET: bucket.bucket,
      FILES_ACCESS_KEY_ID: bucket.accessKeyId,
      FILES_SECRET_ACCESS_KEY: bucket.secretAccessKey
    })
    // One identity for both: a session of one is a session of the other
    const identity = stubIdentity(cognito)
    app = await createApp({ logger: logger() }, testServices({ database, identity, files }))
    await app.listen(0)
    url = await app.getUrl()
    // The same API with no bucket configured
    unstored = await createApp({ logger: logger() }, testServices({ database, identity }))
    await unstored.listen(0)
    unstoredUrl = await unstored.getUrl()
  })

  beforeEach(() => {
    cognito.failing = null
    bucket.failing = null
  })

  afterAll(async () => {
    await app.close()
    await unstored.close()
    await cognito.stop()
    await bucket.stop()
    await drop()
  })

  it('refuses every route of the settings to a visitor with no session, except the picture of an avatar', async () => {
    for (const [method, path] of [
      ['PATCH', '/account'],
      ['POST', '/account/email'],
      ['POST', '/account/email/confirm'],
      ['POST', '/account/password'],
      ['PUT', '/account/avatar'],
      ['DELETE', '/account/avatar']
    ] as const) {
      expect(codeOf(await call(method, path, undefined, {}))).toEqual([401, 'unauthenticated'])
    }
    expect(codeOf(await call('GET', '/files/avatars/22222222-2222-4222-8222-222222222222.jpg'))).toEqual([
      404,
      'not_found'
    ])
  })

  it('keeps that the onboarding and the tour are behind the person, for every device of theirs', async () => {
    const { cookie } = await person('guides@example.com')
    expect(accountOf(await call('GET', '/account', cookie))).toMatchObject({ onboardingDone: false, tourDone: false })

    expect(accountOf(await call('PATCH', '/account', cookie, { onboardingDone: true }))).toMatchObject({
      onboardingDone: true,
      tourDone: false
    })
    await call('PATCH', '/account', cookie, { tourDone: true })
    expect(accountOf(await call('PATCH', '/account', cookie, { tourDone: false }))).toMatchObject({
      onboardingDone: true,
      tourDone: false
    })
    expect((await call('PATCH', '/account', cookie, { tourDone: 'yes' })).status).toBe(400)
  })

  it('sets a name, trimmed, and clears it with an empty one, and sets a time zone, and refuses what is none', async () => {
    const { cookie } = await person('name@example.com')

    expect(accountOf(await call('PATCH', '/account', cookie, { name: '  Ann Lee  ' }))).toMatchObject({
      name: 'Ann Lee',
      avatarUrl: null
    })
    expect(accountOf(await call('PATCH', '/account', cookie, { timeZone: 'Europe/London' }))).toMatchObject({
      name: 'Ann Lee',
      timeZone: 'Europe/London'
    })
    expect(accountOf(await call('GET', '/account', cookie))).toMatchObject({
      name: 'Ann Lee',
      timeZone: 'Europe/London'
    })
    expect(accountOf(await call('PATCH', '/account', cookie, { name: '   ' })).name).toBeNull()

    for (const body of [
      {},
      { name: 'x'.repeat(81) },
      { timeZone: 'Mars/Olympus' },
      { language: 'de' },
      { email: 'a@example.com' }
    ]) {
      expect(codeOf(await call('PATCH', '/account', cookie, body))).toEqual([400, 'validation_failed'])
    }
    expect(cognito.calls).not.toContain('UpdateUserAttributes')
  })

  it('writes a new language to the pool first, so that a refusal of the pool changes nothing', async () => {
    const { cookie, email } = await person('language@example.com')
    const pool = cognito.people.find((known) => known.email === email)

    cognito.failing = 'LimitExceededException'
    expect(codeOf(await call('PATCH', '/account', cookie, { language: 'en', name: 'Ann' }))).toEqual([
      429,
      'too_many_attempts'
    ])
    cognito.failing = 'ResourceNotFoundException'
    expect(codeOf(await call('PATCH', '/account', cookie, { language: 'en', name: 'Ann' }))).toEqual([
      503,
      'identity_unavailable'
    ])
    cognito.failing = null
    expect(accountOf(await call('GET', '/account', cookie))).toMatchObject({ language: 'uk', name: null })

    expect(accountOf(await call('PATCH', '/account', cookie, { language: 'en' }))).toMatchObject({ language: 'en' })
    expect(pool?.locale).toBe('en')
    expect(accountOf(await call('POST', '/session', undefined, { email, password: pool?.password })).language).toBe(
      'en'
    )
  })

  it('changes the email by the code the pool sends, and keeps the old one until then', async () => {
    const { cookie, email } = await person('before@example.com')

    expect(
      await call('POST', '/account/email', cookie, { email: ' After@Example.com ', password: STUB_PASSWORD })
    ).toMatchObject({
      status: 200,
      body: { sent: true }
    })
    expect(accountOf(await call('GET', '/account', cookie)).email).toBe(email)
    expect(codeOf(await call('POST', '/account/email/confirm', cookie, { code: WRONG_CODE }))).toEqual([
      422,
      'code_refused'
    ])
    expect(codeOf(await call('POST', '/account/email/confirm', cookie, { code: 'abc' }))).toEqual([
      400,
      'validation_failed'
    ])

    expect(accountOf(await call('POST', '/account/email/confirm', cookie, { code: ` ${STUB_CODE} ` })).email).toBe(
      'After@Example.com'
    )
    expect(accountOf(await call('GET', '/account', cookie)).email).toBe('After@Example.com')
    const pool = cognito.people.find((known) => known.email === 'After@Example.com')
    expect(
      (await call('POST', '/session', undefined, { email: 'after@example.com', password: pool?.password })).status
    ).toBe(200)
    expect(codeOf(await call('POST', '/session', undefined, { email, password: pool?.password }))).toEqual([
      401,
      'sign_in_refused'
    ])
  })

  it('refuses an email that another account has, and answers the pool that limits or fails', async () => {
    const { cookie } = await person('mine@example.com')
    cognito.add({ email: 'taken@example.com' })

    expect(
      codeOf(await call('POST', '/account/email', cookie, { email: 'new@example.com', password: 'a guess' }))
    ).toEqual([422, 'current_password_refused'])
    expect(
      codeOf(await call('POST', '/account/email', cookie, { email: 'taken@example.com', password: STUB_PASSWORD }))
    ).toEqual([409, 'email_taken'])
    expect(
      codeOf(await call('POST', '/account/email', cookie, { email: 'not an email', password: STUB_PASSWORD }))
    ).toEqual([400, 'validation_failed'])

    await call('POST', '/account/email', cookie, { email: 'later@example.com', password: STUB_PASSWORD })
    cognito.add({ email: 'later@example.com' })
    expect(codeOf(await call('POST', '/account/email/confirm', cookie, { code: STUB_CODE }))).toEqual([
      409,
      'email_taken'
    ])
    expect(accountOf(await call('GET', '/account', cookie)).email).toBe('mine@example.com')

    cognito.failing = 'LimitExceededException'
    expect(
      codeOf(await call('POST', '/account/email', cookie, { email: 'x@example.com', password: STUB_PASSWORD }))
    ).toEqual([429, 'too_many_attempts'])
    cognito.failing = 'ResourceNotFoundException'
    expect(codeOf(await call('POST', '/account/email/confirm', cookie, { code: STUB_CODE }))).toEqual([
      503,
      'identity_unavailable'
    ])
  })

  it('changes the password when the current one is right, and the old one is no more', async () => {
    const { cookie, email } = await person('password@example.com')
    const pool = cognito.people.find((known) => known.email === email)
    const old = pool?.password as string

    expect(
      codeOf(await call('POST', '/account/password', cookie, { currentPassword: 'not it', newPassword: NEW_PASSWORD }))
    ).toEqual([422, 'current_password_refused'])
    expect(
      codeOf(await call('POST', '/account/password', cookie, { currentPassword: old, newPassword: 'short' }))
    ).toEqual([400, 'validation_failed'])
    cognito.failing = 'InvalidPasswordException'
    expect(
      codeOf(await call('POST', '/account/password', cookie, { currentPassword: old, newPassword: NEW_PASSWORD }))
    ).toEqual([422, 'password_refused'])
    cognito.failing = 'LimitExceededException'
    expect(
      codeOf(await call('POST', '/account/password', cookie, { currentPassword: old, newPassword: NEW_PASSWORD }))
    ).toEqual([429, 'too_many_attempts'])
    cognito.failing = null

    expect(
      await call('POST', '/account/password', cookie, { currentPassword: old, newPassword: NEW_PASSWORD })
    ).toMatchObject({ status: 200, body: { changed: true } })
    expect(codeOf(await call('POST', '/session', undefined, { email, password: old }))).toEqual([
      401,
      'sign_in_refused'
    ])
    expect((await call('POST', '/session', undefined, { email, password: NEW_PASSWORD })).status).toBe(200)
  })

  it('keeps an avatar under a key, serves it from the service with the headers of a file that never changes, and replaces and removes it', async () => {
    const { cookie, id } = await person('avatar@example.com')

    const first = accountOf(await call('PUT', '/account/avatar', cookie, { image: JPEG_BASE64 }))
    expect(first.avatarUrl).toMatch(AVATAR_PATH)
    const stored = await database.user.findUniqueOrThrow({ where: { id } })
    expect(stored.avatarKey).toBe(first.avatarUrl?.replace('/api/files/', ''))
    expect(JSON.stringify(stored)).not.toContain(bucket.url)
    expect([...bucket.objects.keys()]).toEqual([stored.avatarKey])

    const served = await call('GET', (first.avatarUrl as string).replace('/api', ''))
    expect(served.status).toBe(200)
    expect(Buffer.from(served.body as ArrayBuffer)).toEqual(JPEG)
    expect(
      Object.fromEntries(
        ['content-type', 'cache-control', 'x-content-type-options', 'content-security-policy'].map((name) => [
          name,
          served.headers.get(name)
        ])
      )
    ).toEqual({
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'"
    })

    const second = accountOf(await call('PUT', '/account/avatar', cookie, { image: JPEG_BASE64 }))
    expect(second.avatarUrl).not.toBe(first.avatarUrl)
    expect(bucket.objects.size).toBe(1)
    expect(codeOf(await call('GET', (first.avatarUrl as string).replace('/api', '')))).toEqual([404, 'not_found'])

    expect(accountOf(await call('DELETE', '/account/avatar', cookie)).avatarUrl).toBeNull()
    expect(bucket.objects.size).toBe(0)
    expect(accountOf(await call('DELETE', '/account/avatar', cookie)).avatarUrl).toBeNull()
    expect((await database.user.findUniqueOrThrow({ where: { id } })).avatarKey).toBeNull()
  })

  it('refuses a picture that is not a JPEG, is larger than 64 kB, or is no base64, and keeps nothing', async () => {
    const { cookie } = await person('refused@example.com')
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64')
    const large = Buffer.concat([JPEG, Buffer.alloc(64 * 1024)]).toString('base64')
    bucket.calls.length = 0

    expect(codeOf(await call('PUT', '/account/avatar', cookie, { image: png }))).toEqual([422, 'image_refused'])
    expect(codeOf(await call('PUT', '/account/avatar', cookie, { image: large }))).toEqual([422, 'image_refused'])
    expect(codeOf(await call('PUT', '/account/avatar', cookie, { image: 'not base64!' }))).toEqual([
      400,
      'validation_failed'
    ])
    expect(codeOf(await call('PUT', '/account/avatar', cookie, {}))).toEqual([400, 'validation_failed'])

    expect(bucket.calls).toEqual([])
    expect(accountOf(await call('GET', '/account', cookie)).avatarUrl).toBeNull()
  })

  it('answers 404 to a name that is no avatar before it asks the storage, and 503 when the storage gives no answer', async () => {
    const { cookie } = await person('files@example.com')
    const avatar = accountOf(await call('PUT', '/account/avatar', cookie, { image: JPEG_BASE64 }))
    const path = (avatar.avatarUrl as string).replace('/api', '')
    bucket.calls.length = 0

    for (const name of [
      'avatar.jpg',
      'x.png',
      path.split('/').at(-1)?.replace('.jpg', '') ?? '',
      '..%2Fsecret',
      'A'.repeat(300)
    ]) {
      expect(codeOf(await call('GET', `/files/avatars/${name}`))).toEqual([404, 'not_found'])
    }
    expect(bucket.calls).toEqual([])

    bucket.failing = 403
    expect(codeOf(await call('GET', path))).toEqual([503, 'files_unavailable'])
    expect(codeOf(await call('PUT', '/account/avatar', cookie, { image: JPEG_BASE64 }))).toEqual([
      503,
      'files_unavailable'
    ])
    bucket.failing = null
    expect(accountOf(await call('GET', '/account', cookie)).avatarUrl).toBe(avatar.avatarUrl)
  })

  it('keeps the new avatar when the file before it cannot be deleted, which is logged and nothing more', async () => {
    const { cookie } = await person('leftover@example.com')
    await call('PUT', '/account/avatar', cookie, { image: JPEG_BASE64 })
    const before = lines.length
    const kept = bucket.objects.size
    // The put goes through, the delete after it fails: the bucket refuses the second call only
    const put = bucket.objects.set.bind(bucket.objects)
    bucket.objects.set = (key, value) => {
      const result = put(key, value)
      bucket.failing = 403
      return result
    }

    const changed = await call('PUT', '/account/avatar', cookie, { image: JPEG_BASE64 })
    bucket.objects.set = put
    bucket.failing = null

    expect(accountOf(changed).avatarUrl).toMatch(AVATAR_PATH)
    expect(bucket.objects.size).toBe(kept + 1)
    expect(lines.slice(before).join('')).toContain('An avatar that was replaced was not deleted')
  })

  it('answers 503 for a picture where no bucket is configured, and removes an avatar that is none', async () => {
    const { cookie } = await person('unstored@example.com')

    expect(codeOf(await call('PUT', '/account/avatar', cookie, { image: JPEG_BASE64 }, unstoredUrl))).toEqual([
      503,
      'files_unavailable'
    ])
    expect(
      codeOf(
        await call('GET', '/files/avatars/22222222-2222-4222-8222-222222222222.jpg', undefined, undefined, unstoredUrl)
      )
    ).toEqual([503, 'files_unavailable'])
    expect(accountOf(await call('DELETE', '/account/avatar', cookie, undefined, unstoredUrl)).avatarUrl).toBeNull()
  })

  it('has no line of the log with a password, a code, a picture, a token or a cookie', () => {
    const written = lines.join('')

    expect(written).toContain('The file storage gave no answer')
    expect(written).toContain('The identity provider gave no answer')
    for (const secret of [PASSWORD, NEW_PASSWORD, STUB_CODE, WRONG_CODE, JPEG_BASE64, 'not it', 'session=']) {
      expect(written).not.toContain(secret)
    }
    for (const person of cognito.people) {
      expect(written).not.toContain(person.password)
      expect(written).not.toContain(cognito.accessTokenOf(person))
    }
    expect(written).not.toMatch(/eyJ/)
  })
})
