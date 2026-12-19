import type { INestApplication } from '@nestjs/common'
import { PERMISSION, roleSchema, signUpSettingsSchema, waitingListSchema } from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const NONE = '00000000-0000-4000-8000-00000000ffff'

describe("the API's sign-up in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  let OWNER: SignedInUser
  let MANAGER: SignedInUser
  let APPROVER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  async function grant(email: string, name: string, permissions: string[]): Promise<SignedInUser> {
    const admin = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${admin.id}/roles/${role.id}`)).status).toBe(200)
    return admin
  }

  /** Puts an account on the waiting list, as a first sign-in under the switches does. */
  const makeWait = async (user: SignedInUser): Promise<void> => {
    await database.user.update({ where: { id: user.id }, data: { access: 'waiting' } })
  }
  const accessOf = async (user: SignedInUser): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id: user.id } }))?.access

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_signup')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({ database, identity: stubIdentity(cognito), queue: new InMemoryJobQueue() })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    MANAGER = await grant('manager@example.com', 'sign-up managers', [PERMISSION.SignupManage])
    APPROVER = await grant('approver@example.com', 'approvers', [PERMISSION.WaitlistApprove])
    VIEWER = await grant('viewer@example.com', 'viewers', [PERMISSION.UsersView])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('answers the switches with what they count to either permission and to no one else', async () => {
    const settings = signUpSettingsSchema.parse((await call(MANAGER, 'GET', '/admin/signup')).body)
    expect(settings.switches).toEqual({ open: true, waitingList: false, cap: null })
    expect(settings.waiting).toBe(0)
    expect(settings.activeAccounts).toBeGreaterThanOrEqual(2)
    expect((await call(APPROVER, 'GET', '/admin/signup')).status).toBe(200)
    expect((await call(VIEWER, 'GET', '/admin/signup')).status).toBe(403)
    expect((await call(VIEWER, 'GET', '/admin/signup/waiting')).status).toBe(403)
    expect((await call(ANN, 'GET', '/admin/signup')).status).toBe(403)
    expect((await call(null, 'GET', '/admin/signup')).status).toBe(401)
  })

  it('sets the three switches at once for signup.manage, and refuses a cap that is not a whole number of 0 or more', async () => {
    const switches = { open: true, waitingList: true, cap: 0 }
    const saved = signUpSettingsSchema.parse((await call(MANAGER, 'PUT', '/admin/signup', switches)).body)
    expect(saved.switches).toEqual(switches)
    expect(signUpSettingsSchema.parse((await call(APPROVER, 'GET', '/admin/signup')).body).switches).toEqual(switches)

    for (const bad of [
      { open: true, waitingList: false, cap: -1 },
      { open: true, waitingList: false, cap: 1.5 },
      { open: true, waitingList: false, cap: 1_000_001 },
      { open: true, waitingList: false },
      { open: true, waitingList: false, cap: null, extra: 1 }
    ]) {
      expect((await call(MANAGER, 'PUT', '/admin/signup', bad)).status).toBe(400)
    }
    expect((await call(APPROVER, 'PUT', '/admin/signup', switches)).status).toBe(403)
    expect(signUpSettingsSchema.parse((await call(MANAGER, 'GET', '/admin/signup')).body).switches).toEqual(switches)

    await call(MANAGER, 'PUT', '/admin/signup', { open: false, waitingList: false, cap: null })
    expect(signUpSettingsSchema.parse((await call(MANAGER, 'GET', '/admin/signup')).body).switches.open).toBe(false)
    await call(MANAGER, 'PUT', '/admin/signup', { open: true, waitingList: true, cap: 0 })
  })

  it('lists the waiting, the longest-waiting first, and approves one past the cap, once', async () => {
    await makeWait(ANN)
    await new Promise((resolve) => setTimeout(resolve, 5))
    await makeWait(BOB)
    const list = waitingListSchema.parse((await call(APPROVER, 'GET', '/admin/signup/waiting')).body)
    expect(list.total).toBe(2)
    expect(list.people.map(({ email }) => email)).toEqual(['ann@example.com', 'bob@example.com'])

    // The cap is 0 and the waiting list is on: the approval is past both
    const after = waitingListSchema.parse(
      (await call(APPROVER, 'PUT', `/admin/signup/waiting/${ANN.id}/approval`)).body
    )
    expect(after.people.map(({ email }) => email)).toEqual(['bob@example.com'])
    expect(await accessOf(ANN)).toBe('active')
    expect(signUpSettingsSchema.parse((await call(MANAGER, 'GET', '/admin/signup')).body).waiting).toBe(1)

    expect((await call(APPROVER, 'PUT', `/admin/signup/waiting/${ANN.id}/approval`)).status).toBe(404)
    expect((await call(APPROVER, 'PUT', `/admin/signup/waiting/${NONE}/approval`)).status).toBe(404)
    expect((await call(APPROVER, 'PUT', '/admin/signup/waiting/not-an-id/approval')).status).toBe(404)
    expect((await call(MANAGER, 'PUT', `/admin/signup/waiting/${BOB.id}/approval`)).status).toBe(403)
    expect(await accessOf(BOB)).toBe('waiting')
  })

  it('removes a person who waits for signup.manage only: their record goes, an active one, an admin and a stranger stay', async () => {
    expect((await call(APPROVER, 'DELETE', `/admin/signup/waiting/${BOB.id}`)).status).toBe(403)
    expect(await accessOf(BOB)).toBe('waiting')

    expect((await call(MANAGER, 'DELETE', `/admin/signup/waiting/${ANN.id}`)).status).toBe(404)
    expect(await accessOf(ANN)).toBe('active')
    expect((await call(MANAGER, 'DELETE', `/admin/signup/waiting/${NONE}`)).status).toBe(404)
    expect((await call(MANAGER, 'DELETE', '/admin/signup/waiting/not-an-id')).status).toBe(404)
    await makeWait(VIEWER)
    const sessions = await database.session.count({ where: { userId: VIEWER.id } })
    expect(sessions).toBeGreaterThan(0)
    expect((await call(MANAGER, 'DELETE', `/admin/signup/waiting/${VIEWER.id}`)).status).toBe(404)
    expect(await accessOf(VIEWER)).toBe('waiting')
    // A refused removal ends no session
    expect(await database.session.count({ where: { userId: VIEWER.id } })).toBe(sessions)
    await database.user.update({ where: { id: VIEWER.id }, data: { access: 'active' } })

    const removed = waitingListSchema.parse((await call(MANAGER, 'DELETE', `/admin/signup/waiting/${BOB.id}`)).body)
    expect(removed).toEqual({ people: [], total: 0 })
    expect(await database.user.findUnique({ where: { id: BOB.id } })).toBeNull()
    expect(await database.session.count({ where: { userId: BOB.id } })).toBe(0)
  })
})
