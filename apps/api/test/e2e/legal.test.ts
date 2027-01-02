import type { INestApplication } from '@nestjs/common'
import {
  accountSchema,
  apiErrorSchema,
  LEGAL_VERSIONS,
  legalAcceptanceSchema,
  legalNoticeSchema
} from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { CognitoStub, STUB_CODE } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { TEST_OWNER, TEST_SUPPORT, testServices } from '../support/services.js'
import { signedIn, stubIdentity } from '../support/signed-in.js'

// The end-to-end spec of the legal pages (task 14.5): the API with an owner named, and the same with none. Needs Docker.

const PASSWORD = 'correct horse battery staple'

describe('the legal pages through the API', () => {
  const cognito = new CognitoStub()
  let named: INestApplication
  let unnamed: INestApplication
  let database: Database
  let drop: () => Promise<void>
  let url: string
  let urlUnnamed: string

  const call = (base: string, method: string, path: string, body?: unknown, cookie?: string): Promise<Response> =>
    fetch(`${base}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie !== undefined && { cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })

  beforeAll(async () => {
    await cognito.start()
    const test = await createTestDatabase('api_legal')
    database = test.database
    drop = test.drop
    // One identity for both, so that a session of the one is the other's too
    const identity = stubIdentity(cognito)
    named = await createApp({ logger: false }, testServices({ database, identity }))
    await named.listen(0)
    url = await named.getUrl()
    unnamed = await createApp(
      { logger: false },
      testServices({ database, identity, legalOwner: null, supportAddress: null })
    )
    await unnamed.listen(0)
    urlUnnamed = await unnamed.getUrl()
  })

  afterAll(async () => {
    await named.close()
    await unnamed.close()
    await cognito.stop()
    await drop()
  })

  it('name the owner and the versions in force, to anyone', async () => {
    const notice = legalNoticeSchema.parse(await (await call(url, 'GET', '/legal')).json())
    expect(notice).toEqual({ owner: TEST_OWNER, support: TEST_SUPPORT, versions: LEGAL_VERSIONS })
    const closed = legalNoticeSchema.parse(await (await call(urlUnnamed, 'GET', '/legal')).json())
    expect(closed.owner).toBeNull()
    expect(closed.support).toBeNull()
  })

  it('keep the versions a person accepted at the sign-up, and give them to the account made at the first sign-in', async () => {
    const email = 'New.Person@example.com'
    const signUp = await call(url, 'POST', '/sign-up', {
      email,
      password: PASSWORD,
      language: 'en',
      acceptsTerms: true
    })
    expect(signUp.status).toBe(200)
    await call(url, 'POST', '/sign-up/confirm', { email, code: STUB_CODE })
    const signedInResponse = await call(url, 'POST', '/session', { email, password: PASSWORD })
    const account = accountSchema.parse(await signedInResponse.json())
    const cookie = (signedInResponse.headers.get('set-cookie') ?? '').split(';')[0]

    const rows = await database.legalAcceptance.findMany({ where: { userId: account.id } })
    expect(rows.map((row) => `${row.document}:${row.version}`).sort()).toEqual([
      `privacy:${LEGAL_VERSIONS.privacy}`,
      `terms:${LEGAL_VERSIONS.terms}`
    ])
    expect(
      legalAcceptanceSchema.parse(await (await call(url, 'GET', '/account/legal', undefined, cookie)).json())
    ).toEqual({
      accepted: true,
      published: true,
      versions: LEGAL_VERSIONS
    })
  })

  it('ask a user who signed in with no sign-up of ours, until they accept', async () => {
    const user = await signedIn(url, cognito, 'google.person@example.com')

    const before = legalAcceptanceSchema.parse(
      await (await call(url, 'GET', '/account/legal', undefined, user.cookie)).json()
    )
    expect(before).toMatchObject({ accepted: false, published: true })

    const accepted = await call(url, 'POST', '/account/legal', undefined, user.cookie)
    expect(legalAcceptanceSchema.parse(await accepted.json()).accepted).toBe(true)
    expect(await database.legalAcceptance.count({ where: { userId: user.id } })).toBe(2)
    expect((await call(url, 'GET', '/account/legal')).status).toBe(401)
  })

  it('ask a user who accepted the pages of 2026-12-25 for both the terms and the privacy policy, and keep what they accepted (I-232, I-243)', async () => {
    const user = await signedIn(url, cognito, 'accepted.before@example.com')
    // What this user accepted when the terms and the policy were both of 2026-12-25
    await database.legalAcceptance.deleteMany({ where: { userId: user.id } })
    await database.legalAcceptance.createMany({
      data: ['terms', 'privacy'].map((document) => ({
        id: crypto.randomUUID(),
        email: 'accepted.before@example.com',
        userId: user.id,
        document,
        version: '2026-12-25',
        acceptedAt: new Date('2026-12-26T10:00:00Z')
      }))
    })
    expect(LEGAL_VERSIONS).toMatchObject({ terms: '2027-01-01', privacy: '2027-01-02' })

    const asked = legalAcceptanceSchema.parse(
      await (await call(url, 'GET', '/account/legal', undefined, user.cookie)).json()
    )
    expect(asked).toEqual({ accepted: false, published: true, versions: LEGAL_VERSIONS })

    const accepted = await call(url, 'POST', '/account/legal', undefined, user.cookie)
    expect(legalAcceptanceSchema.parse(await accepted.json()).accepted).toBe(true)
    const rows = await database.legalAcceptance.findMany({ where: { userId: user.id } })
    expect(rows.map((row) => `${row.document}:${row.version}`).sort()).toEqual([
      'privacy:2026-12-25',
      'privacy:2027-01-02',
      'terms:2026-12-25',
      'terms:2027-01-01'
    ])
  })

  it('ask a user who accepted both texts of 2027-01-01 for the privacy policy alone, and keep the terms they accepted (18.9)', async () => {
    const user = await signedIn(url, cognito, 'accepted.0-3-0@example.com')
    await database.legalAcceptance.deleteMany({ where: { userId: user.id } })
    await database.legalAcceptance.createMany({
      data: ['terms', 'privacy'].map((document) => ({
        id: crypto.randomUUID(),
        email: 'accepted.0-3-0@example.com',
        userId: user.id,
        document,
        version: '2027-01-01',
        acceptedAt: new Date('2027-01-01T10:00:00Z')
      }))
    })

    const asked = legalAcceptanceSchema.parse(
      await (await call(url, 'GET', '/account/legal', undefined, user.cookie)).json()
    )
    expect(asked).toEqual({ accepted: false, published: true, versions: LEGAL_VERSIONS })

    const accepted = await call(url, 'POST', '/account/legal', undefined, user.cookie)
    expect(legalAcceptanceSchema.parse(await accepted.json()).accepted).toBe(true)
    const rows = await database.legalAcceptance.findMany({ where: { userId: user.id } })
    expect(rows.map((row) => `${row.document}:${row.version}`).sort()).toEqual([
      'privacy:2027-01-01',
      'privacy:2027-01-02',
      'terms:2027-01-01'
    ])
  })

  it('close the sign-up and the first sign-in of a new person while no owner is named, and ask no one to accept', async () => {
    expect(await (await call(urlUnnamed, 'GET', '/sign-up/status')).json()).toEqual({ open: false, waitingList: false })
    const refused = await call(urlUnnamed, 'POST', '/sign-up', {
      email: 'late@example.com',
      password: PASSWORD,
      language: 'en',
      acceptsTerms: true
    })
    expect([refused.status, apiErrorSchema.parse(await refused.json()).code]).toEqual([403, 'sign_up_closed'])
    expect(cognito.people.some(({ email }) => email === 'late@example.com')).toBe(false)

    cognito.add({ email: 'tester@example.com', password: PASSWORD })
    const firstSignIn = await call(urlUnnamed, 'POST', '/session', { email: 'tester@example.com', password: PASSWORD })
    expect(firstSignIn.status).toBe(403)

    // An account that exists is signed in, and is not asked for what cannot be accepted
    const user = await signedIn(url, cognito, 'invited@example.com')
    const existing = await call(urlUnnamed, 'GET', '/account/legal', undefined, user.cookie)
    expect(legalAcceptanceSchema.parse(await existing.json())).toMatchObject({ accepted: false, published: false })
    const accept = await call(urlUnnamed, 'POST', '/account/legal', undefined, user.cookie)
    expect([accept.status, apiErrorSchema.parse(await accept.json()).code]).toEqual([403, 'legal_not_published'])
  })
})
