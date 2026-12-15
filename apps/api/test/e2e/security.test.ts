import type { INestApplication } from '@nestjs/common'
import { activeSessionsSchema } from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { CognitoStub, STUB_CODE } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'
import { stubIdentity } from '../support/signed-in.js'

// The end-to-end spec of an account's security (task 12.17): its sessions, and what a change or a reset of the password does to them.
// Needs Docker.

const PASSWORD = 'correct horse battery staple'
const NEW_PASSWORD = 'another horse, another staple'

describe("an account's security through the API", () => {
  const cognito = new CognitoStub()
  let app: INestApplication
  let database: Database
  let url: string
  let drop: () => Promise<void>

  async function call(method: string, path: string, cookie?: string, body?: unknown): Promise<Response> {
    return fetch(`${url}/api${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'user-agent': 'Firefox/140.0',
        ...(cookie !== undefined && { cookie })
      },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
  }

  async function signIn(email: string, password = PASSWORD): Promise<string> {
    const response = await call('POST', '/session', undefined, { email, password })
    expect(response.status).toBe(200)
    return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  }

  const statusOf = async (cookie: string): Promise<number> => (await call('GET', '/account', cookie)).status

  beforeAll(async () => {
    await cognito.start()
    const test = await createTestDatabase('api_security')
    database = test.database
    drop = test.drop
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it("lists the user's sessions and signs one out, its refresh token revoked, and no one else's", async () => {
    cognito.add({ email: 'ann@example.com', password: PASSWORD })
    cognito.add({ email: 'bob@example.com', password: PASSWORD })
    const mine = await signIn('ann@example.com')
    const other = await signIn('ann@example.com')
    const bobs = await signIn('bob@example.com')

    const { sessions } = activeSessionsSchema.parse(await (await call('GET', '/account/sessions', mine)).json())
    expect(sessions).toHaveLength(2)
    expect(sessions.filter(({ current }) => current)).toHaveLength(1)
    expect(sessions[0]?.device).toContain('Firefox')
    const otherId = sessions.find(({ current }) => !current)?.id ?? ''
    const bobsId =
      activeSessionsSchema.parse(await (await call('GET', '/account/sessions', bobs)).json()).sessions[0]?.id ?? ''

    expect((await call('DELETE', `/account/sessions/${bobsId}`, mine)).status).toBe(404)
    cognito.calls.length = 0
    const ended = await call('DELETE', `/account/sessions/${otherId}`, mine)
    expect(ended.status).toBe(200)
    expect(ended.headers.get('set-cookie')).toBeNull()
    expect(cognito.calls).toEqual(['RevokeToken'])
    expect(await statusOf(other)).toBe(401)
    expect(await statusOf(mine)).toBe(200)
    expect(await statusOf(bobs)).toBe(200)

    const own =
      activeSessionsSchema.parse(await (await call('GET', '/account/sessions', mine)).json()).sessions[0]?.id ?? ''
    const out = await call('DELETE', `/account/sessions/${own}`, mine)
    expect(out.headers.get('set-cookie')).toContain('session=; Max-Age=0')
    expect(await statusOf(mine)).toBe(401)
  })

  it('signs every session out, this one too', async () => {
    cognito.add({ email: 'cid@example.com', password: PASSWORD })
    const [first, second] = [await signIn('cid@example.com'), await signIn('cid@example.com')]

    const out = await call('DELETE', '/account/sessions', first)
    expect(out.status).toBe(200)
    expect(out.headers.get('set-cookie')).toContain('session=; Max-Age=0')
    expect([await statusOf(first), await statusOf(second)]).toEqual([401, 401])
  })

  it('ends the other sessions when the password is changed, and every one when it is reset', async () => {
    cognito.add({ email: 'dee@example.com', password: PASSWORD })
    const [changer, elsewhere] = [await signIn('dee@example.com'), await signIn('dee@example.com')]

    expect(
      (await call('POST', '/account/password', changer, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }))
        .status
    ).toBe(200)
    expect([await statusOf(changer), await statusOf(elsewhere)]).toEqual([200, 401])

    expect((await call('POST', '/password/forgot', undefined, { email: 'DEE@example.com' })).status).toBe(200)
    const reset = await call('POST', '/password/reset', undefined, {
      email: 'DEE@example.com',
      code: STUB_CODE,
      password: PASSWORD
    })
    expect(reset.status).toBe(200)
    expect(await statusOf(changer)).toBe(401)
    expect(await database.session.count({ where: { user: { email: 'dee@example.com' } } })).toBe(0)
  })
})
