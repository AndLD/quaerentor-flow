import type { INestApplication } from '@nestjs/common'
import { apiErrorSchema } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import type { Database } from '@quaerentor/modules/database'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'
import { stubIdentity } from '../support/signed-in.js'

// The end-to-end spec of the limit of its own on the sign-up (I-153): the API as it runs, with the user pool's stub and a clock that the test
// moves. Needs Docker.

const PASSWORD = 'correct horse battery staple'
const HOUR_MS = 3_600_000
const PER_ADDRESS = 20
const PER_EMAIL = 5

describe('the limit of the sign-up through the API', () => {
  const cognito = new CognitoStub()
  let now = new Date('2026-12-22T10:10:00Z')
  const clock: Clock = { now: () => now }
  let app: INestApplication
  let database: Database
  let url: string
  let drop: () => Promise<void>

  const signUp = (email: string, address: string): Promise<Response> =>
    fetch(`${url}/api/sign-up`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': address },
      body: JSON.stringify({ email, password: PASSWORD, language: 'en', acceptsTerms: true })
    })

  const known = (email: string): boolean => cognito.people.some((person) => person.email === email)

  beforeAll(async () => {
    await cognito.start()
    const test = await createTestDatabase('api_sign_up_limits')
    database = test.database
    drop = test.drop
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), clock }))
    await app.listen(0)
    url = await app.getUrl()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('answers 429 with its code past the count of an address, spares the pool, and lets the next window in', async () => {
    const address = '203.0.113.10'
    for (let index = 0; index < PER_ADDRESS; index++) {
      expect((await signUp(`person${String(index)}@example.com`, address)).status).toBe(200)
    }

    const refused = await signUp('one-more@example.com', address)
    expect(refused.status).toBe(429)
    expect(apiErrorSchema.parse(await refused.json()).code).toBe('too_many_attempts')
    expect(known('one-more@example.com')).toBe(false)
    // Another address is not touched by it
    expect((await signUp('elsewhere@example.com', '203.0.113.11')).status).toBe(200)

    now = new Date(now.getTime() + HOUR_MS)
    expect((await signUp('one-more@example.com', address)).status).toBe(200)
  })

  it('answers 429 past the count of an email, whatever the address, and keeps no address or email in the counts', async () => {
    const email = 'repeated@example.com'
    expect((await signUp(email, '198.51.100.1')).status).toBe(200)
    for (let index = 1; index < PER_EMAIL; index++) {
      // The pool says that the account exists, which is counted all the same
      expect((await signUp(email, `198.51.100.${String(index + 1)}`)).status).toBe(409)
    }

    const refused = await signUp(email, '198.51.100.99')
    expect(refused.status).toBe(429)
    expect(apiErrorSchema.parse(await refused.json()).code).toBe('too_many_attempts')
    const keys = (await database.requestCount.findMany({ select: { key: true } })).map(({ key }) => key)
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.some((key) => key.includes('example.com') || key.includes('198.51.100'))).toBe(false)
  })
})
