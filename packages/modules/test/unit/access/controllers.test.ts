import { ConflictException, type ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common'
import { PERMISSION, PERMISSIONS } from '@quaerentor/contracts'
import type { AuditLog } from '../../../src/access/application/audit-log.js'
import { AccessModule, createAccessControl } from '../../../src/access/access.module.js'
import { ACCESS_CONTROL, ACCESS_REFUSAL, AccessControl } from '../../../src/access/application/access-control.js'
import { SUPER_ADMIN_ROLE_ID } from '../../../src/access/domain/role.js'
import { accessRefusal, idOf } from '../../../src/access/interfaces/access-error.js'
import { AdminsController } from '../../../src/access/interfaces/admins.controller.js'
import { OwnAccessController, sessionSecretFrom } from '../../../src/access/interfaces/own-access.controller.js'
import { RolesController } from '../../../src/access/interfaces/roles.controller.js'
import { USER_DEFAULTS, USER_ACCESS, type User } from '../../../src/accounts/domain/user.js'
import type { Sessions } from '../../../src/accounts/application/sessions.js'
import type { Database } from '../../../src/database/index.js'
import { MemoryRoles } from '../../support/memory-roles.js'

const userOf = (id: string): User => ({
  ...USER_DEFAULTS,
  id,
  email: `${id}@example.com`,
  name: null,
  avatarKey: null,
  access: USER_ACCESS.Active,
  eraseAt: null,
  createdAt: new Date('2026-12-17T10:00:00Z')
})

const OWNER = userOf('owner')
const ANN = userOf('ann')
const UNKNOWN = '00000000-0000-4000-8000-00000000ffff'
const noted = (): void => undefined

function setUp(): { roles: RolesController; admins: AdminsController; own: OwnAccessController; store: MemoryRoles } {
  const store = new MemoryRoles()
  for (const name of ['owner', 'ann']) store.users.set(name, { id: name, email: `${name}@example.com` })
  let next = 0
  const access = new AccessControl(
    store,
    { now: () => new Date('2026-12-17T10:00:00Z') },
    () => `00000000-0000-4000-8000-00000000000${String((next += 2))}`,
    { record: () => Promise.resolve() } as unknown as AuditLog
  )
  return {
    roles: new RolesController(access),
    admins: new AdminsController(access),
    own: new OwnAccessController(access, { hasSecondFactor: () => Promise.resolve(true) } as unknown as Sessions),
    store
  }
}

describe('the controllers of the access', () => {
  it("answer the catalog, the roles, a role made, changed and deleted, and the user's own access", async () => {
    const { roles, own, store } = setUp()
    await store.grantFirst('owner', SUPER_ADMIN_ROLE_ID)

    expect(roles.catalog()).toEqual({ permissions: PERMISSIONS })
    const made = await roles.create(OWNER, { name: 'support', permissions: [PERMISSION.UsersView] })
    expect(made).toMatchObject({ name: 'support', permissions: [PERMISSION.UsersView], builtIn: false, holders: 0 })
    expect(await roles.update(OWNER, made.id, { name: 'helpers', permissions: [] })).toMatchObject({ name: 'helpers' })
    expect((await roles.list()).roles.map((role) => role.name)).toEqual(['super-admin', 'helpers'])
    expect(await roles.delete(OWNER, made.id, noted)).toEqual({ deleted: true })
    expect(await own.get(OWNER, undefined)).toEqual({
      roles: [{ id: SUPER_ADMIN_ROLE_ID, name: 'super-admin' }],
      permissions: PERMISSIONS,
      secondFactor: true
    })
  })

  it("read the secret of the request's session from its cookie", () => {
    const context = (headers: Record<string, string>): ExecutionContext =>
      ({ switchToHttp: () => ({ getRequest: () => ({ headers }) }) }) as unknown as ExecutionContext

    expect(sessionSecretFrom(undefined, context({ cookie: 'a=1; session=the-secret' }))).toBe('the-secret')
    expect(sessionSecretFrom(undefined, context({}))).toBeUndefined()
  })

  it('answer each refusal of a role with its error', async () => {
    const { roles, store } = setUp()
    await store.grantFirst('owner', SUPER_ADMIN_ROLE_ID)
    await roles.create(OWNER, { name: 'support', permissions: [] })

    await expect(roles.create(ANN, { name: 'mine', permissions: [PERMISSION.UsersView] })).rejects.toBeInstanceOf(
      ForbiddenException
    )
    await expect(roles.create(OWNER, { name: 'support', permissions: [] })).rejects.toBeInstanceOf(ConflictException)
    await expect(roles.update(OWNER, SUPER_ADMIN_ROLE_ID, { name: 'x', permissions: [] })).rejects.toBeInstanceOf(
      ForbiddenException
    )
    await expect(roles.delete(OWNER, UNKNOWN, noted)).rejects.toBeInstanceOf(NotFoundException)
    await expect(roles.delete(OWNER, 'not-an-id', noted)).rejects.toBeInstanceOf(NotFoundException)
  })

  it('give and take roles, list the admins and find a user by email', async () => {
    const { roles, admins, store } = setUp()
    await store.grantFirst('owner', SUPER_ADMIN_ROLE_ID)
    const made = await roles.create(OWNER, { name: 'support', permissions: [PERMISSION.UsersView] })
    // The path's ids are checked by the controllers, so this user has one
    store.users.set(UNKNOWN, { id: UNKNOWN, email: 'zoe@example.com' })
    expect((await admins.grant(OWNER, UNKNOWN, made.id)).roles).toEqual([{ id: made.id, name: 'support' }])
    expect((await admins.list()).admins.map((admin) => admin.id)).toEqual(['owner', UNKNOWN])
    expect((await admins.find({ email: 'zoe@example.com' })).id).toBe(UNKNOWN)
    expect((await admins.revoke(OWNER, UNKNOWN, made.id, noted)).roles).toEqual([])

    await expect(admins.find({ email: 'nobody@example.com' })).rejects.toBeInstanceOf(NotFoundException)
    await expect(admins.grant(ANN, UNKNOWN, made.id)).rejects.toBeInstanceOf(ForbiddenException)
    await expect(admins.revoke(OWNER, 'not-an-id', made.id, noted)).rejects.toBeInstanceOf(NotFoundException)
    await expect(admins.revoke(ANN, UNKNOWN, made.id, noted)).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('map every refusal to its HTTP error, and a path that is no id to 404', () => {
    expect(accessRefusal(ACCESS_REFUSAL.NotFound)).toBeInstanceOf(NotFoundException)
    expect(accessRefusal(ACCESS_REFUSAL.NotHeld)).toMatchObject({ response: { code: 'permission_not_held' } })
    expect(accessRefusal(ACCESS_REFUSAL.BuiltIn)).toMatchObject({ response: { code: 'role_built_in' } })
    expect(accessRefusal(ACCESS_REFUSAL.NameTaken)).toMatchObject({ response: { code: 'role_name_taken' } })
    expect(accessRefusal(ACCESS_REFUSAL.LastSuperAdmin)).toMatchObject({ response: { code: 'last_super_admin' } })
    expect(idOf(UNKNOWN)).toBe(UNKNOWN)
    expect(() => idOf('1 or 1=1')).toThrow(NotFoundException)
  })

  it('are made over a store by the factory of the module and by its provider', () => {
    const clock = { now: () => new Date() }
    expect(createAccessControl({} as Database, clock)).toBeInstanceOf(AccessControl)
    const providers = Reflect.getMetadata('providers', AccessModule) as {
      provide: unknown
      useFactory?: (database: Database, clock: { now: () => Date }) => unknown
    }[]
    const provider = providers.find((each) => each.provide === ACCESS_CONTROL)
    expect(provider?.useFactory?.({} as unknown as Database, clock)).toBeInstanceOf(AccessControl)
  })
})
