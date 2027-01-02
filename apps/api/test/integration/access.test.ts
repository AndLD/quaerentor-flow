import type { INestApplication } from '@nestjs/common'
import { METHOD_METADATA } from '@nestjs/common/constants.js'
import { ModulesContainer } from '@nestjs/core'
import {
  adminSchema,
  API_ROUTES,
  apiErrorSchema,
  ownAccessSchema,
  PERMISSION,
  PERMISSIONS,
  roleListSchema,
  roleSchema
} from '@quaerentor/contracts'
import {
  ACCESS_CONTROL,
  type AccessControl,
  isAdminRoute,
  requiredOf,
  SUPER_ADMIN_ROLE_ID
} from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

describe("the API's roles and permissions", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  let ZOE: SignedInUser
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
  const status = async (user: SignedInUser, method: string, path: string, body?: unknown): Promise<number> =>
    (await call(user, method, path, body)).status
  const makeRole = async (name: string, permissions: string[]): Promise<string> =>
    roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body).id

  beforeAll(async () => {
    const test = await createTestDatabase('api_access')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    ANN = await signedInWithSecondFactor(url, cognito, 'ann@example.com')
    BOB = await signedInWithSecondFactor(url, cognito, 'bob@example.com')
    ZOE = await signedIn(url, cognito, 'zoe@example.com')
    const made = await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')
    expect(made.ok).toBe(true)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('names a permission on every route of the admin area that the application serves', () => {
    const routes: string[] = []
    const unnamed: string[] = []
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (typeof metatype !== 'function') continue
        const prototype = metatype.prototype as Record<string, unknown>
        for (const name of Object.getOwnPropertyNames(prototype)) {
          const handler = prototype[name]
          if (typeof handler !== 'function' || Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue
          if (!isAdminRoute(metatype, handler)) continue
          routes.push(`${metatype.name}.${name}`)
          if (requiredOf(metatype, handler).length === 0) unnamed.push(`${metatype.name}.${name}`)
        }
      }
    }

    expect(routes.length).toBeGreaterThanOrEqual(9)
    expect(unnamed).toEqual([])
  })

  it('refuses every route of the admin area to a visitor and to a user who holds no role', async () => {
    const admin = Object.values(API_ROUTES).filter((route) => route.path.startsWith('/admin/'))
    expect(admin.length).toBeGreaterThanOrEqual(9)
    for (const route of admin) {
      const path = route.path.replace(/\{[^}]+\}/g, SUPER_ADMIN_ROLE_ID)
      const body = route.method === 'get' || route.method === 'delete' ? undefined : {}
      const visitor = await call(null, route.method, path, body)
      const user = await call(BOB, route.method, path, body)
      // The page of test payments is not there for anyone without its permission (17.15): not found, not refused
      const hidden = route.path.startsWith('/admin/billing/test')
      expect([route.operationId, visitor.status, user.status, code(user)]).toEqual([
        route.operationId,
        401,
        hidden ? 404 : 403,
        hidden ? 'not_found' : 'permission_missing'
      ])
    }
  })

  it('gives the first super-admin every permission, and anyone else none until given a role', async () => {
    const owner = ownAccessSchema.parse((await call(OWNER, 'GET', '/account/access')).body)

    expect(owner).toEqual({
      roles: [{ id: SUPER_ADMIN_ROLE_ID, name: 'super-admin' }],
      permissions: PERMISSIONS,
      secondFactor: true
    })
    expect(ownAccessSchema.parse((await call(ANN, 'GET', '/account/access')).body)).toEqual({
      roles: [],
      permissions: [],
      secondFactor: true
    })
    expect((await call(null, 'GET', '/account/access')).status).toBe(401)
    expect(roleListSchema.parse((await call(OWNER, 'GET', '/admin/roles')).body).roles[0]).toMatchObject({
      builtIn: true,
      holders: 1
    })
  })

  it('allows an endpoint by a role, by either of two roles, and takes one role away at once', async () => {
    const roles = await makeRole('role keepers', [PERMISSION.RolesManage])
    const admins = await makeRole('admin keepers', [PERMISSION.AdminsManage, PERMISSION.UsersView])

    expect(await status(ANN, 'GET', '/admin/permissions')).toBe(403)
    expect(await status(OWNER, 'PUT', `/admin/admins/${ANN.id}/roles/${roles}`)).toBe(200)
    expect(await status(ANN, 'GET', '/admin/permissions')).toBe(200)
    expect(await status(ANN, 'GET', '/admin/admins')).toBe(403)

    const both = adminSchema.parse((await call(OWNER, 'PUT', `/admin/admins/${ANN.id}/roles/${admins}`)).body)
    expect(both.roles.map((role) => role.name)).toEqual(['admin keepers', 'role keepers'])
    expect(await status(ANN, 'GET', '/admin/admins')).toBe(200)
    expect(ownAccessSchema.parse((await call(ANN, 'GET', '/account/access')).body).permissions).toEqual([
      PERMISSION.UsersView,
      PERMISSION.RolesManage,
      PERMISSION.AdminsManage
    ])

    // Taken away: the next request is refused, and what the other role gives stays
    expect(await status(OWNER, 'DELETE', `/admin/admins/${ANN.id}/roles/${roles}`)).toBe(200)
    expect(await status(ANN, 'GET', '/admin/permissions')).toBe(403)
    expect(await status(ANN, 'GET', '/admin/roles')).toBe(200)
    expect(await status(ANN, 'GET', '/admin/admins')).toBe(200)

    // A role deleted takes its permissions from its holders at once too
    expect(await status(OWNER, 'DELETE', `/admin/roles/${admins}`)).toBe(200)
    expect(await status(ANN, 'GET', '/admin/admins')).toBe(403)
  })

  it('closes the admin area to a session that did not pass the authenticator app, whatever its roles hold', async () => {
    const everything = await makeRole('everything', [PERMISSION.RolesManage, PERMISSION.AdminsManage])
    expect(await status(OWNER, 'PUT', `/admin/admins/${ZOE.id}/roles/${everything}`)).toBe(200)

    const closed = await call(ZOE, 'GET', '/admin/roles')
    expect([closed.status, code(closed)]).toEqual([403, 'second_factor_required'])
    expect(await status(ZOE, 'POST', '/admin/roles', { name: 'mine', permissions: [] })).toBe(403)
    // The cabinet's own route tells the web why, and still answers
    expect(ownAccessSchema.parse((await call(ZOE, 'GET', '/account/access')).body)).toMatchObject({
      permissions: [PERMISSION.RolesManage, PERMISSION.AdminsManage],
      secondFactor: false
    })
    // A user without a role is told they hold none, not to sign in again
    expect(code(await call(await signedIn(url, cognito, 'kim@example.com'), 'GET', '/admin/roles'))).toBe(
      'permission_missing'
    )
  })

  it('lets nobody give, take or change a permission they do not hold', async () => {
    const keepers = await makeRole('keepers', [PERMISSION.RolesManage, PERMISSION.AdminsManage])
    const support = await makeRole('support', [PERMISSION.UsersView])
    await call(OWNER, 'PUT', `/admin/admins/${BOB.id}/roles/${keepers}`)

    const refusals = [
      await call(BOB, 'PUT', `/admin/admins/${BOB.id}/roles/${SUPER_ADMIN_ROLE_ID}`),
      await call(BOB, 'PUT', `/admin/admins/${BOB.id}/roles/${support}`),
      await call(BOB, 'DELETE', `/admin/admins/${OWNER.id}/roles/${SUPER_ADMIN_ROLE_ID}`),
      await call(BOB, 'POST', '/admin/roles', { name: 'mine', permissions: [PERMISSION.UsersView] }),
      await call(BOB, 'PUT', `/admin/roles/${keepers}`, {
        name: 'keepers',
        permissions: [PERMISSION.RolesManage, PERMISSION.AdminsManage, PERMISSION.UsersView]
      }),
      await call(BOB, 'PUT', `/admin/roles/${support}`, { name: 'support', permissions: [] }),
      await call(BOB, 'DELETE', `/admin/roles/${support}`)
    ]

    expect(refusals.map((answer) => [answer.status, code(answer)])).toEqual(
      refusals.map(() => [403, 'permission_not_held'])
    )
    expect(ownAccessSchema.parse((await call(BOB, 'GET', '/account/access')).body).permissions).toEqual([
      PERMISSION.RolesManage,
      PERMISSION.AdminsManage
    ])
    // What Bob holds, he gives
    expect(await status(BOB, 'POST', '/admin/roles', { name: 'mine', permissions: [PERMISSION.AdminsManage] })).toBe(
      200
    )
  })

  it('never changes or deletes the super-admin role, and its last holder keeps it', async () => {
    const changed = await call(OWNER, 'PUT', `/admin/roles/${SUPER_ADMIN_ROLE_ID}`, { name: 'mine', permissions: [] })
    const deleted = await call(OWNER, 'DELETE', `/admin/roles/${SUPER_ADMIN_ROLE_ID}`)
    const taken = await call(OWNER, 'DELETE', `/admin/admins/${OWNER.id}/roles/${SUPER_ADMIN_ROLE_ID}`)

    expect([changed.status, code(changed), deleted.status, code(deleted)]).toEqual([
      403,
      'role_built_in',
      403,
      'role_built_in'
    ])
    expect([taken.status, code(taken)]).toEqual([409, 'last_super_admin'])
    expect(await database.userRole.count({ where: { roleId: SUPER_ADMIN_ROLE_ID } })).toBe(1)
  })

  it('finds a user by email, and answers a name taken, an unknown id and a bad body', async () => {
    const found = await call(OWNER, 'POST', '/admin/admins/search', { email: 'BOB@example.com' })
    expect(adminSchema.parse(found.body).id).toBe(BOB.id)
    expect(await status(OWNER, 'POST', '/admin/admins/search', { email: 'nobody@example.com' })).toBe(404)

    const taken = await call(OWNER, 'POST', '/admin/roles', { name: 'super-admin', permissions: [] })
    expect([taken.status, code(taken)]).toEqual([409, 'role_name_taken'])
    expect(await status(OWNER, 'POST', '/admin/roles', { name: 'x', permissions: ['users.everything'] })).toBe(400)
    expect(await status(OWNER, 'POST', '/admin/roles', { name: 'x', permissions: ['users.view', 'users.view'] })).toBe(
      400
    )
    expect(await status(OWNER, 'PUT', `/admin/admins/not-an-id/roles/${SUPER_ADMIN_ROLE_ID}`)).toBe(404)
    expect(await status(OWNER, 'PUT', `/admin/admins/${ANN.id}/roles/00000000-0000-4000-8000-00000000ffff`)).toBe(404)
    expect(await status(OWNER, 'DELETE', '/admin/roles/00000000-0000-4000-8000-00000000ffff')).toBe(404)
  })
})
