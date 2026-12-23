import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  authenticatorResetSchema,
  deletionCancelledSchema,
  deletionErasedSchema,
  pendingDeletionListSchema,
  PERMISSION,
  roleSchema,
  userSignedOutSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import {
  CognitoStub,
  STUB_AUTHENTICATOR_CODE
} from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// What an admin does to a user's sign-in and to the deletions that wait (task 13.11): the routes as the API serves them, over the user pool's
// stub. Needs Docker.

const NONE = '00000000-0000-4000-8000-00000000ffff'
const PASSWORD = 'a-good-password'

describe("the API's actions on a user's security and deletion", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  const cognito = new CognitoStub()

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

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code
  const notified = (userId: string, kind: string): Promise<number> =>
    database.notification.count({ where: { userId, kind } })
  const audited = (targetId: string, action: string): Promise<number> =>
    database.auditEntry.count({ where: { targetId, action } })

  /** A person who asked to delete their account: signed in, then the deletion with their password. */
  async function deleting(email: string): Promise<SignedInUser> {
    const person = await signedIn(url, cognito, email)
    const asked = await fetch(`${url}/api/account/deletion`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: person.cookie },
      body: JSON.stringify({ password: PASSWORD })
    })
    expect(asked.status).toBe(200)
    return person
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_user_security')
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
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'viewers', permissions: [PERMISSION.UsersView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('signs a user out everywhere for users.security alone, and tells the user and the log', async () => {
    const ann = await signedIn(url, cognito, 'ann@example.com')
    const second = await fetch(`${url}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ann@example.com', password: PASSWORD })
    })
    const other = (second.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const path = `/admin/users/${ann.id}/sign-out`

    expect(code(await call(null, 'POST', path))).toBe('unauthenticated')
    expect(code(await call(VIEWER, 'POST', path))).toBe('permission_missing')
    expect((await call(OWNER, 'POST', `/admin/users/${NONE}/sign-out`)).status).toBe(404)
    expect((await call(OWNER, 'POST', '/admin/users/not-an-id/sign-out')).status).toBe(404)
    expect((await call(ann, 'GET', '/account')).status).toBe(200)

    const answer = await call(OWNER, 'POST', path)

    expect(answer.status).toBe(200)
    expect(userSignedOutSchema.parse(answer.body)).toEqual({ signedOut: true })
    expect((await call(ann, 'GET', '/account')).status).toBe(401)
    expect((await call({ id: ann.id, cookie: other }, 'GET', '/account')).status).toBe(401)
    expect(await notified(ann.id, 'security.signed_out_everywhere')).toBe(1)
    expect(await audited(ann.id, 'user.sign_out')).toBe(1)
    expect(await audited(NONE, 'user.sign_out')).toBe(0)
  })

  it('resets the multi-factor sign-in, so that the password alone signs the person in, and leaves their sessions', async () => {
    const cy = await signedInWithSecondFactor(url, cognito, 'cy@example.com')
    const path = `/admin/users/${cy.id}/reset-authenticator`
    const asksCode = async (): Promise<boolean> =>
      (
        await fetch(`${url}/api/session`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'cy@example.com', password: PASSWORD })
        })
      ).status === 403

    expect(await asksCode()).toBe(true)
    expect(code(await call(VIEWER, 'POST', path))).toBe('permission_missing')
    expect((await call(OWNER, 'POST', `/admin/users/${NONE}/reset-authenticator`)).status).toBe(404)
    // A role holder's second factor stays: their roles are taken first
    const refusedAdmin = await call(OWNER, 'POST', `/admin/users/${VIEWER.id}/reset-authenticator`)
    expect([refusedAdmin.status, code(refusedAdmin)]).toEqual([409, 'user_is_admin'])
    expect(await asksCode()).toBe(true)

    const answer = await call(OWNER, 'POST', path)

    expect(authenticatorResetSchema.parse(answer.body)).toEqual({ reset: true })
    expect(await asksCode()).toBe(false)
    expect((await call(cy, 'GET', '/account')).status).toBe(200)
    expect(await notified(cy.id, 'security.mfa_disabled')).toBe(1)
    expect(await audited(cy.id, 'user.reset_authenticator')).toBe(1)
  })

  it('answers that no one can be asked when the identity provider has no key of its administrator', async () => {
    const plain = await signedIn(url, cognito, 'plain@example.com')
    const bare = await createApp(
      { logger: false },
      testServices({ database, identity: stubIdentity(cognito, false), queue: new InMemoryJobQueue() })
    )
    await bare.listen(0)
    try {
      const bareUrl = await bare.getUrl()
      // The owner signs in here too, with a session of this app's own key: the first app's sessions are not read by it
      const first = await fetch(`${bareUrl}/api/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'owner@example.com', password: PASSWORD })
      })
      const pending = (first.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
      const second = await fetch(`${bareUrl}/api/session/second-factor`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: pending },
        body: JSON.stringify({ code: STUB_AUTHENTICATOR_CODE })
      })
      const cookie = (second.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
      const gone = await fetch(`${bareUrl}/api/admin/users/${plain.id}/reset-authenticator`, {
        method: 'POST',
        headers: { cookie }
      })
      expect(gone.status).toBe(503)
      expect(apiErrorSchema.parse(await gone.json()).code).toBe('identity_unavailable')
    } finally {
      await bare.close()
    }
    expect(await audited(plain.id, 'user.reset_authenticator')).toBe(0)
  })

  it('lists the deletions that wait for users.deletion alone, cancels one and tells the user', async () => {
    const dee = await deleting('dee@example.com')
    const path = `/admin/deletions/${dee.id}`

    expect(code(await call(VIEWER, 'GET', '/admin/deletions'))).toBe('permission_missing')
    expect(code(await call(VIEWER, 'DELETE', path))).toBe('permission_missing')
    const listed = pendingDeletionListSchema.parse((await call(OWNER, 'GET', '/admin/deletions')).body)
    expect(listed.deletions).toEqual([
      expect.objectContaining({ userId: dee.id, email: 'dee@example.com', admin: false })
    ])

    expect(deletionCancelledSchema.parse((await call(OWNER, 'DELETE', path)).body)).toEqual({ cancelled: true })

    expect(await database.accountDeletion.count({ where: { userId: dee.id } })).toBe(0)
    expect(await notified(dee.id, 'account.deletion_cancelled')).toBe(1)
    expect(await audited(dee.id, 'deletion.cancel')).toBe(1)
    expect(pendingDeletionListSchema.parse((await call(OWNER, 'GET', '/admin/deletions')).body).deletions).toEqual([])
    expect((await call(OWNER, 'DELETE', path)).status).toBe(404)
    expect((await call(OWNER, 'DELETE', '/admin/deletions/not-an-id')).status).toBe(404)
  })

  it("erases an account now: the pool's user, the rows and the log's entry, and no one else's", async () => {
    const eve = await deleting('eve@example.com')
    const fay = await deleting('fay@example.com')
    const path = `/admin/deletions/${eve.id}/erase`

    expect(code(await call(VIEWER, 'POST', path))).toBe('permission_missing')
    expect((await call(OWNER, 'POST', `/admin/deletions/${NONE}/erase`)).status).toBe(404)
    expect(await database.user.count({ where: { id: eve.id } })).toBe(1)

    expect(deletionErasedSchema.parse((await call(OWNER, 'POST', path)).body)).toEqual({ erased: true })

    expect(await database.user.count({ where: { id: eve.id } })).toBe(0)
    expect(cognito.people.some(({ email }) => email === 'eve@example.com')).toBe(false)
    expect(cognito.people.some(({ email }) => email === 'fay@example.com')).toBe(true)
    expect(await database.user.count({ where: { id: fay.id } })).toBe(1)
    expect(await database.accountDeletion.count({ where: { userId: fay.id } })).toBe(1)
    expect(await audited(eve.id, 'deletion.erase_now')).toBe(1)
    expect((await call(OWNER, 'POST', path)).status).toBe(404)
  })

  it('does not erase an account that holds a role, which the last super-admin’s is, but cancels its deletion', async () => {
    const gil = await deleting('gil@example.com')
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'watchers', permissions: [PERMISSION.UsersView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${gil.id}/roles/${role.id}`)).status).toBe(200)

    const refused = await call(OWNER, 'POST', `/admin/deletions/${gil.id}/erase`)

    expect(refused.status).toBe(409)
    expect(code(refused)).toBe('user_is_admin')
    expect(await database.user.count({ where: { id: gil.id } })).toBe(1)
    expect(pendingDeletionListSchema.parse((await call(OWNER, 'GET', '/admin/deletions')).body).deletions).toEqual(
      expect.arrayContaining([expect.objectContaining({ userId: gil.id, admin: true })])
    )
    expect((await call(OWNER, 'DELETE', `/admin/deletions/${gil.id}`)).status).toBe(200)
  })
})
