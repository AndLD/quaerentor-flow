import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  accountDeletionSchema,
  accountSchema,
  apiErrorSchema,
  dataExportSchema,
  runsQueue,
  type Account
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { ACCOUNT_ERASURE, type AccountErasure } from '@quaerentor/modules/account-data'
import { createIdentity } from '@quaerentor/modules/accounts'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { erasureQueue } from '@quaerentor/contracts'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'

// The end-to-end spec of the export and of the deletion of an account (task 12.18): the API as it runs, with the user pool's stub and a clock
// the test moves. Needs Docker.

const SITE = 'http://site.test'
const PASSWORD = 'correct horse battery staple'
const DAY_MS = 24 * 60 * 60 * 1000
const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const configuration = Object.fromEntries(
  Object.entries(owner).filter(([key]) => key !== 'language' && key !== 'timeZone')
)

describe('the export and the deletion of an account through the API', () => {
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let now = new Date('2026-12-12T10:00:00Z')
  const clock: Clock = { now: () => now }
  let app: INestApplication
  let database: Database
  let url: string
  let drop: () => Promise<void>

  async function call(method: string, path: string, cookie?: string, body?: unknown): Promise<Response> {
    return fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie !== undefined && { cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
  }

  const cookieOf = (response: Response): string => (response.headers.get('set-cookie') ?? '').split(';')[0] ?? ''

  /** A person of the pool with an account here, signed in with their password, who has two bots that run on their schedules. */
  async function person(email: string): Promise<{ id: string; cookie: string }> {
    cognito.add({ email, password: PASSWORD })
    const response = await call('POST', '/session', undefined, { email, password: PASSWORD })
    const cookie = cookieOf(response)
    const { id } = accountSchema.parse(await response.json())
    await raiseLimits(database, id)
    for (const name of ['News', 'Sport']) {
      expect((await call('POST', '/bots', cookie, { name, configuration })).status).toBe(200)
    }
    return { id, cookie }
  }

  const signIn = async (email: string): Promise<string> =>
    cookieOf(await call('POST', '/session', undefined, { email, password: PASSWORD }))

  const codeOf = async (response: Response): Promise<[number, string]> => [
    response.status,
    apiErrorSchema.parse(await response.json()).code
  ]

  /** The repeated jobs of a user's bots in the queue: two times of day each, in the owner's configuration. */
  const schedules = async (userId: string): Promise<number> => {
    const botIds = (await database.bot.findMany({ where: { userId }, select: { id: true } })).map(({ id }) => id)
    return (await queue.scheduleIds(runsQueue())).filter((id) => botIds.some((botId) => id.startsWith(`${botId}@`)))
      .length
  }

  const erase = async (): Promise<void> => {
    await queue.send(erasureQueue, { task: 'erase-due' }, { id: `erase-${String(now.getTime())}` })
    await queue.runPending()
  }

  beforeAll(async () => {
    await cognito.start()
    cognito.callbackUrls.push(`${SITE}/api/session/google/callback`)
    const test = await createTestDatabase('api_account_deletion')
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
    app = await createApp({ logger: false }, testServices({ database, identity, clock, queue }))
    await app.listen(0)
    url = await app.getUrl()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('refuses a wrong password, and with the right one pauses the bots, ends the sessions and tells when the data is erased', async () => {
    const ann = await person('ann@example.com')
    const other = await signIn('ann@example.com')
    const scheduled = await schedules(ann.id)
    expect(scheduled).toBeGreaterThan(0)

    expect(await codeOf(await call('POST', '/account/deletion', ann.cookie, { password: 'wrong' }))).toEqual([
      422,
      'current_password_refused'
    ])
    expect(await codeOf(await call('POST', '/account/deletion', ann.cookie, {}))).toEqual([
      422,
      'current_password_refused'
    ])
    expect(await database.accountDeletion.count()).toBe(0)
    expect(await schedules(ann.id)).toBe(scheduled)

    cognito.calls.length = 0
    const asked = await call('POST', '/account/deletion', ann.cookie, { password: PASSWORD })

    expect(asked.status).toBe(200)
    expect(accountDeletionSchema.parse(await asked.json()).eraseAt).toBe(
      new Date(now.getTime() + 30 * DAY_MS).toISOString()
    )
    expect(asked.headers.get('set-cookie')).toContain('session=; Max-Age=0')
    expect(await database.bot.count({ where: { userId: ann.id, state: 'paused' } })).toBe(2)
    expect(await schedules(ann.id)).toBe(0)
    // The password's check ends the sign-in it makes, and the other session's token is revoked; the asking one's is kept for the erasure
    expect(cognito.calls.filter((name) => name === 'RevokeToken')).toHaveLength(2)
    expect((await call('GET', '/account', ann.cookie)).status).toBe(401)
    expect((await call('GET', '/account', other)).status).toBe(401)
  })

  it('lets a person sign in during the 30 days to see the date, export the data and keep the account, and refuses them the rest', async () => {
    const ann = await person('bea@example.com')
    await call('POST', '/account/deletion', ann.cookie, { password: PASSWORD })

    const cookie = await signIn('bea@example.com')
    const account: Account = accountSchema.parse(await (await call('GET', '/account', cookie)).json())
    expect(account.eraseAt).toBe(new Date(now.getTime() + 30 * DAY_MS).toISOString())
    for (const [method, path] of [
      ['GET', '/bots'],
      ['GET', '/account/limits'],
      ['GET', '/account/sessions'],
      ['PATCH', '/account'],
      ['POST', '/bots']
    ] as const) {
      expect(await codeOf(await call(method, path, cookie, method === 'GET' ? undefined : {}))).toEqual([
        403,
        'account_deleting'
      ])
    }

    const exported = await call('GET', '/account/export', cookie)
    expect(exported.status).toBe(200)
    expect(exported.headers.get('content-disposition')).toBe('attachment; filename="quaerentor-data-2026-12-12.json"')
    expect(exported.headers.get('cache-control')).toBe('no-store')
    expect(exported.headers.get('content-type')).toContain('application/json')
    const text = await exported.text()
    const data = dataExportSchema.parse(JSON.parse(text))
    expect(data.profile).toMatchObject({ id: ann.id, email: 'bea@example.com' })
    expect(data.bots.map(({ name }) => name).sort()).toEqual(['News', 'Sport'])
    expect(data.bots.every(({ state }) => state === 'paused')).toBe(true)
    for (const forbidden of ['"record"', 'refreshToken', 'accessToken', 'secretDigest', PASSWORD]) {
      expect(text).not.toContain(forbidden)
    }

    // Asking again changes nothing: the same time, and the session ends as the first did
    const again = await call('POST', '/account/deletion', cookie, { password: PASSWORD })
    expect(accountDeletionSchema.parse(await again.json()).eraseAt).toBe(account.eraseAt)
    expect(await database.accountDeletion.count({ where: { userId: ann.id } })).toBe(1)
    expect((await call('GET', '/account', cookie)).status).toBe(401)

    cognito.calls.length = 0
    const back = await signIn('bea@example.com')
    const kept = await call('DELETE', '/account/deletion', back)
    expect(kept.status).toBe(200)
    expect(accountSchema.parse(await kept.json()).eraseAt).toBeNull()
    expect(cognito.calls).toContain('RevokeToken')
    expect((await call('GET', '/bots', back)).status).toBe(200)
    // The bots stay paused, and the account is as it was
    expect(await database.bot.count({ where: { userId: ann.id, state: 'paused' } })).toBe(2)
    expect(await database.accountDeletion.count({ where: { userId: ann.id } })).toBe(0)
    // Keeping an account that is not being deleted is not a failure
    expect((await call('DELETE', '/account/deletion', back)).status).toBe(200)
  })

  it("erases the account when the 30 days have passed: the pool's user, the rows and the sessions, and no one else's", async () => {
    const cy = await person('cy@example.com')
    const dee = await person('dee@example.com')
    const deeScheduled = await schedules(dee.id)
    const asked = now
    await call('POST', '/account/deletion', cy.cookie, { password: PASSWORD })

    now = new Date(asked.getTime() + 29 * DAY_MS)
    await erase()
    expect(await database.user.count({ where: { id: cy.id } })).toBe(1)

    now = new Date(asked.getTime() + 30 * DAY_MS + 60_000)
    await erase()

    expect(await database.user.count({ where: { id: cy.id } })).toBe(0)
    expect(await database.bot.count({ where: { userId: cy.id } })).toBe(0)
    expect(cognito.people.some(({ email }) => email === 'cy@example.com')).toBe(false)
    expect(cognito.people.some(({ email }) => email === 'dee@example.com')).toBe(true)
    expect(await database.bot.count({ where: { userId: dee.id } })).toBe(2)
    expect(await database.accountDeletion.count()).toBe(0)
    expect(await schedules(dee.id)).toBe(deeScheduled)
    expect((await call('POST', '/session', undefined, { email: 'cy@example.com', password: PASSWORD })).status).toBe(
      401
    )

    // The same email signs up again: a new account that has nothing of the old one
    cognito.add({ email: 'cy@example.com', password: PASSWORD })
    const fresh = await call('POST', '/session', undefined, { email: 'cy@example.com', password: PASSWORD })
    const account = accountSchema.parse(await fresh.json())
    expect(account.id).not.toBe(cy.id)
    expect(account.eraseAt).toBeNull()
    expect(accountSchema.parse(await (await call('GET', '/account', cookieOf(fresh))).json()).eraseAt).toBeNull()
    expect(await database.bot.count({ where: { userId: account.id } })).toBe(0)
  })

  it('asks an account made with Google for no password, and erases it the same way', async () => {
    const jar = new Map<string, string>()
    const get = async (address: string): Promise<{ status: number; location: string }> => {
      const response = await fetch(address, {
        redirect: 'manual',
        headers: { cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; ') }
      })
      for (const line of response.headers.getSetCookie()) {
        const [name = '', value = ''] = (line.split(';')[0] ?? '').split('=')
        jar.set(name, value)
      }
      return { status: response.status, location: response.headers.get('location') ?? '' }
    }
    let step = await get(`${url}/api/session/google?locale=en`)
    for (;;) {
      expect(step.status).toBe(302)
      const page = await (await fetch(step.location)).text()
      const request = /name="request" value="([^"]+)"/.exec(page)?.[1] ?? ''
      const chosen = await fetch(`${cognito.url}/stub-google`, {
        method: 'POST',
        body: new URLSearchParams({ request, email: 'gus@example.com', verified: 'on' }),
        redirect: 'manual'
      })
      const back = new URL(chosen.headers.get('location') ?? '')
      step = await get(`${url}${back.pathname}${back.search}`)
      if (!step.location.startsWith(cognito.url)) break
    }
    const cookie = `session=${jar.get('session') ?? ''}`
    const { id } = accountSchema.parse(await (await call('GET', '/account', cookie)).json())

    const asked = await call('POST', '/account/deletion', cookie, {})
    expect(asked.status).toBe(200)
    expect(await database.accountDeletion.count({ where: { userId: id } })).toBe(1)

    now = new Date(now.getTime() + 31 * DAY_MS)
    const erasure = app.get<AccountErasure>(ACCOUNT_ERASURE)
    await erasure.eraseDue()

    expect(await database.user.count({ where: { id } })).toBe(0)
    expect(cognito.people.some(({ email }) => email === 'gus@example.com')).toBe(false)
  })

  it('exports the data of an account on the waiting list too, and shows it nothing else', async () => {
    const eve = await person('eve@example.com')
    await database.user.update({ where: { id: eve.id }, data: { access: 'waiting' } })

    const exported = await call('GET', '/account/export', eve.cookie)

    expect(exported.status).toBe(200)
    expect(dataExportSchema.parse(await exported.json()).profile.access).toBe('waiting')
    expect(await codeOf(await call('GET', '/bots', eve.cookie))).toEqual([403, 'awaiting_approval'])
    expect(await codeOf(await call('POST', '/account/deletion', eve.cookie, { password: PASSWORD }))).toEqual([
      403,
      'awaiting_approval'
    ])
  })

  it('keeps an hourly job of the erasure in the queue, as the API sets it at its start', async () => {
    await app.get<AccountErasure>(ACCOUNT_ERASURE).scheduleErasure()

    expect(await queue.scheduleIds(erasureQueue)).toEqual(['erase-due'])
  })
})
