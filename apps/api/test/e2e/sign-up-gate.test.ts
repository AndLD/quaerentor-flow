import type { INestApplication } from '@nestjs/common'
import { accountSchema, apiErrorSchema } from '@quaerentor/contracts'
import { SIGN_UP_GATE, type SignUpGate } from '@quaerentor/modules/accounts'
import type { Database } from '@quaerentor/modules/database'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'
import { stubIdentity } from '../support/signed-in.js'

// The end-to-end spec of the sign-up's gate (task 12.16): the API as it runs, with the switches set as the admin area (13.9) will set them.
// Needs Docker.

const PASSWORD = 'correct horse battery staple'

describe("the sign-up's gate through the API", () => {
  const cognito = new CognitoStub()
  let app: INestApplication
  let database: Database
  let gate: SignUpGate
  let url: string
  let drop: () => Promise<void>

  async function call(method: string, path: string, body?: unknown, cookie?: string): Promise<Response> {
    return fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie !== undefined && { cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
  }

  const codeOf = async (response: Response): Promise<[number, string]> => [
    response.status,
    apiErrorSchema.parse(await response.json()).code
  ]

  /** A person whose email the pool has confirmed, signing in for the first time. */
  async function firstSignIn(email: string): Promise<Response> {
    cognito.add({ email, password: PASSWORD })
    return call('POST', '/session', { email, password: PASSWORD })
  }

  beforeAll(async () => {
    await cognito.start()
    const test = await createTestDatabase('api_sign_up_gate')
    database = test.database
    drop = test.drop
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    gate = app.get(SIGN_UP_GATE)
  })

  afterEach(async () => {
    await database.signUpSettings.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('takes a sign-up while no admin has set the switches', async () => {
    expect(await (await call('GET', '/sign-up/status')).json()).toEqual({ open: true, waitingList: false })
    const signedIn = await firstSignIn('ann@example.com')
    expect(accountSchema.parse(await signedIn.json()).access).toBe('active')
  })

  it('refuses a sign-up, and the first sign-in of a new person, while the sign-up is closed', async () => {
    await gate.setSwitches({ open: false, waitingList: false, cap: null })

    expect(await (await call('GET', '/sign-up/status')).json()).toEqual({ open: false, waitingList: false })
    expect(
      await codeOf(
        await call('POST', '/sign-up', {
          email: 'new@example.com',
          password: PASSWORD,
          language: 'en',
          acceptsTerms: true
        })
      )
    ).toEqual([403, 'sign_up_closed'])
    expect(cognito.people.some(({ email }) => email === 'new@example.com')).toBe(false)
    expect(await codeOf(await firstSignIn('bob@example.com'))).toEqual([403, 'sign_up_closed'])
    expect(await database.user.count({ where: { email: 'bob@example.com' } })).toBe(0)
  })

  it('puts a person on the waiting list, gives them their waiting page only, and lets them in when approved', async () => {
    await gate.setSwitches({ open: true, waitingList: true, cap: null })
    expect(await (await call('GET', '/sign-up/status')).json()).toEqual({ open: true, waitingList: true })
    const signedIn = await firstSignIn('cid@example.com')
    const account = accountSchema.parse(await signedIn.json())
    const cookie = (signedIn.headers.get('set-cookie') ?? '').split(';')[0]

    expect(account.access).toBe('waiting')
    expect((await call('GET', '/account', undefined, cookie)).status).toBe(200)
    expect(await codeOf(await call('GET', '/bots', undefined, cookie))).toEqual([403, 'awaiting_approval'])
    expect((await gate.waiting()).map(({ email }) => email)).toEqual(['cid@example.com'])

    expect(await gate.approve(account.id)).toBe(true)
    expect((await call('GET', '/bots', undefined, cookie)).status).toBe(200)
    expect(accountSchema.parse(await (await call('GET', '/account', undefined, cookie)).json()).access).toBe('active')
  })

  it('opens accounts up to the cap, and sends the next person to the waiting list', async () => {
    const active = await database.user.count({ where: { access: 'active' } })
    await gate.setSwitches({ open: true, waitingList: false, cap: active + 1 })

    expect(accountSchema.parse(await (await firstSignIn('dee@example.com')).json()).access).toBe('active')
    expect(accountSchema.parse(await (await firstSignIn('eve@example.com')).json()).access).toBe('waiting')
  })
})
