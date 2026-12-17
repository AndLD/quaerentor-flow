import { PERMISSION, PERMISSIONS, type Permission } from '@quaerentor/contracts'
import {
  ACCESS_REFUSAL,
  AccessControl,
  FIRST_SUPER_ADMIN_REFUSAL
} from '../../../src/access/application/access-control.js'
import { isPermission, permissionsOf } from '../../../src/access/application/permissions.js'
import {
  type RoleDraft,
  type RoleRepository,
  ROLE_WRITE_FAILURE,
  type RoleWriteFailure
} from '../../../src/access/application/role-repository.js'
import type { AccessRole } from '../../../src/access/application/permissions.js'
import { type Admin, holdsAll, SUPER_ADMIN_ROLE_ID } from '../../../src/access/domain/role.js'

interface StoredRole {
  id: string
  name: string
  permissions: Permission[]
  builtIn: boolean
}

/** The roles and the users in memory, as the store keeps them. */
class MemoryRoles implements RoleRepository {
  readonly roles = new Map<string, StoredRole>([
    [
      SUPER_ADMIN_ROLE_ID,
      { id: SUPER_ADMIN_ROLE_ID, name: 'super-admin', permissions: [...PERMISSIONS], builtIn: true }
    ]
  ])
  readonly held = new Set<string>()
  readonly users = new Map<string, { id: string; email: string }>()

  private role(stored: StoredRole): AccessRole {
    const holders = [...this.held].filter((key) => key.endsWith(`/${stored.id}`)).length
    return { ...stored, holders }
  }

  list(): Promise<readonly AccessRole[]> {
    return Promise.resolve([...this.roles.values()].map((stored) => this.role(stored)))
  }

  byId(id: string): Promise<AccessRole | null> {
    const stored = this.roles.get(id)
    return Promise.resolve(stored === undefined ? null : this.role(stored))
  }

  rolesOf(userId: string): Promise<readonly AccessRole[]> {
    return Promise.resolve(
      [...this.roles.values()].filter(({ id }) => this.held.has(`${userId}/${id}`)).map((stored) => this.role(stored))
    )
  }

  create(id: string, { name, permissions }: RoleDraft): Promise<AccessRole | RoleWriteFailure> {
    if ([...this.roles.values()].some((role) => role.name === name))
      return Promise.resolve(ROLE_WRITE_FAILURE.NameTaken)
    this.roles.set(id, { id, name, permissions: [...permissions], builtIn: false })
    return this.byId(id) as Promise<AccessRole>
  }

  /** The store's check under its lock: the role as it is now, within what the admin holds. */
  private refusal(id: string, within: readonly Permission[]): RoleWriteFailure | null {
    const stored = this.roles.get(id)
    if (stored === undefined) return ROLE_WRITE_FAILURE.NotFound
    return holdsAll(within, stored.permissions) ? null : ROLE_WRITE_FAILURE.NotHeld
  }

  update(
    id: string,
    { name, permissions }: RoleDraft,
    within: readonly Permission[]
  ): Promise<AccessRole | RoleWriteFailure> {
    const refused = this.refusal(id, within)
    if (refused !== null) return Promise.resolve(refused)
    const stored = this.roles.get(id) as StoredRole
    if (stored.builtIn) return Promise.resolve(ROLE_WRITE_FAILURE.NotFound)
    if ([...this.roles.values()].some((role) => role.name === name && role.id !== id)) {
      return Promise.resolve(ROLE_WRITE_FAILURE.NameTaken)
    }
    this.roles.set(id, { ...stored, name, permissions: [...permissions] })
    return this.byId(id) as Promise<AccessRole>
  }

  delete(id: string, within: readonly Permission[]): Promise<true | RoleWriteFailure> {
    const refused = this.refusal(id, within)
    if (refused !== null) return Promise.resolve(refused)
    if (this.roles.get(id)?.builtIn === true) return Promise.resolve(ROLE_WRITE_FAILURE.NotFound)
    this.roles.delete(id)
    for (const key of this.held) if (key.endsWith(`/${id}`)) this.held.delete(key)
    return Promise.resolve(true)
  }

  private adminOf(user: { id: string; email: string }): Admin {
    const roles = [...this.roles.values()]
      .filter(({ id }) => this.held.has(`${user.id}/${id}`))
      .map(({ id, name }) => ({ id, name }))
    return { id: user.id, email: user.email, name: null, roles }
  }

  admins(): Promise<readonly Admin[]> {
    return Promise.resolve(
      [...this.users.values()].map((user) => this.adminOf(user)).filter((admin) => admin.roles.length > 0)
    )
  }

  admin(userId: string): Promise<Admin | null> {
    const user = this.users.get(userId)
    return Promise.resolve(user === undefined ? null : this.adminOf(user))
  }

  usersOf(email: string): Promise<readonly Admin[]> {
    return Promise.resolve(
      [...this.users.values()].filter((user) => user.email === email).map((user) => this.adminOf(user))
    )
  }

  grant(
    userId: string,
    roleId: string,
    _by: string,
    _at: Date,
    within: readonly Permission[]
  ): Promise<true | RoleWriteFailure> {
    const refused = this.refusal(roleId, within)
    if (refused !== null) return Promise.resolve(refused)
    this.held.add(`${userId}/${roleId}`)
    return Promise.resolve(true)
  }

  grantFirst(userId: string, roleId: string): Promise<boolean> {
    if (!this.roles.has(roleId) || [...this.held].some((key) => key.endsWith(`/${roleId}`)))
      return Promise.resolve(false)
    this.held.add(`${userId}/${roleId}`)
    return Promise.resolve(true)
  }

  revoke(userId: string, roleId: string, within: readonly Permission[]): Promise<true | RoleWriteFailure> {
    const refused = this.refusal(roleId, within)
    if (refused !== null) return Promise.resolve(refused)
    const holders = [...this.held].filter((key) => key.endsWith(`/${roleId}`))
    if (this.roles.get(roleId)?.builtIn === true && holders.length === 1 && holders[0] === `${userId}/${roleId}`) {
      return Promise.resolve(ROLE_WRITE_FAILURE.LastHolder)
    }
    this.held.delete(`${userId}/${roleId}`)
    return Promise.resolve(true)
  }
}

const clock = { now: () => new Date('2026-12-17T10:00:00Z') }

function setUp(): { roles: MemoryRoles; access: AccessControl; told: string[] } {
  const roles = new MemoryRoles()
  for (const name of ['owner', 'ann', 'bob']) roles.users.set(name, { id: name, email: `${name}@example.com` })
  let next = 0
  const told: string[] = []
  const access = new AccessControl(roles, clock, () => `role-${String((next += 1))}`, {
    log: (message) => told.push(message)
  })
  return { roles, access, told }
}

const support = { name: 'support', permissions: [PERMISSION.UsersView, PERMISSION.BotsView] }
const access = { name: 'access', permissions: [PERMISSION.RolesManage, PERMISSION.AdminsManage, PERMISSION.UsersView] }

describe('the permissions', () => {
  it('are the names of the catalog, a stored name it no longer has giving nothing', () => {
    expect(isPermission('users.manage')).toBe(true)
    expect(isPermission('users.everything')).toBe(false)
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length)
  })

  it('of several roles are every permission any of them gives, once each, in the order of the catalog', () => {
    expect(
      permissionsOf([
        { permissions: [PERMISSION.BotsView, PERMISSION.UsersView] },
        { permissions: [PERMISSION.UsersView, PERMISSION.DashboardView] }
      ])
    ).toEqual([PERMISSION.DashboardView, PERMISSION.UsersView, PERMISSION.BotsView])
    expect(permissionsOf([])).toEqual([])
  })

  it('held cover a change only when every permission it names is among them', () => {
    expect(holdsAll(['a', 'b'], ['b'])).toBe(true)
    expect(holdsAll(['a'], ['a', 'b'])).toBe(false)
    expect(holdsAll([], [])).toBe(true)
  })
})

describe('the access control', () => {
  it('gives a user what any of their roles allows, and takes at once only what no other role gives', async () => {
    const { roles, access: control } = setUp()
    await roles.grantFirst('owner', SUPER_ADMIN_ROLE_ID)
    const first = await control.createRole('owner', support)
    const second = await control.createRole('owner', { name: 'viewer', permissions: [PERMISSION.UsersView] })
    if (!first.ok || !second.ok) throw new Error('not made')

    await control.grant('owner', 'ann', first.value.id)
    await control.grant('owner', 'ann', second.value.id)
    expect(await control.permissionsOf('ann')).toEqual([PERMISSION.UsersView, PERMISSION.BotsView])

    await control.revoke('owner', 'ann', first.value.id)
    expect(await control.permissionsOf('ann')).toEqual([PERMISSION.UsersView])
    expect((await control.accessOf('ann')).roles.map((role) => role.name)).toEqual(['viewer'])
  })

  it('lets nobody make, change, give or take a role with a permission they do not hold', async () => {
    const { roles, access: control } = setUp()
    await roles.grantFirst('owner', SUPER_ADMIN_ROLE_ID)
    const made = await control.createRole('owner', access)
    if (!made.ok) throw new Error('not made')
    await control.grant('owner', 'ann', made.value.id)

    // ann manages roles and admins, but holds no bots.view
    expect(await control.createRole('ann', support)).toEqual({ ok: false, error: ACCESS_REFUSAL.NotHeld })
    const other = await control.createRole('owner', support)
    if (!other.ok) throw new Error('not made')
    expect(await control.updateRole('ann', other.value.id, { name: 'x', permissions: [] })).toEqual({
      ok: false,
      error: ACCESS_REFUSAL.NotHeld
    })
    expect(
      await control.updateRole('ann', made.value.id, {
        ...access,
        permissions: [...access.permissions, PERMISSION.BotsView]
      })
    ).toEqual({
      ok: false,
      error: ACCESS_REFUSAL.NotHeld
    })
    expect(await control.deleteRole('ann', other.value.id)).toEqual({ ok: false, error: ACCESS_REFUSAL.NotHeld })
    expect(await control.grant('ann', 'bob', other.value.id)).toEqual({ ok: false, error: ACCESS_REFUSAL.NotHeld })
    expect(await control.grant('ann', 'ann', SUPER_ADMIN_ROLE_ID)).toEqual({ ok: false, error: ACCESS_REFUSAL.NotHeld })
    expect(await control.revoke('ann', 'owner', SUPER_ADMIN_ROLE_ID)).toEqual({
      ok: false,
      error: ACCESS_REFUSAL.NotHeld
    })
    expect(await control.permissionsOf('ann')).toEqual(access.permissions.slice().sort(byCatalog))

    // What ann holds, she may give
    const given = await control.grant('ann', 'bob', made.value.id)
    expect(given.ok && given.value.roles.map((role) => role.name)).toEqual(['access'])
  })

  it('checks the role as the store has it at the write, not as it was read before', async () => {
    const { roles, access: control } = setUp()
    await roles.grantFirst('owner', SUPER_ADMIN_ROLE_ID)
    const keepers = await control.createRole('owner', access)
    const target = await control.createRole('owner', { name: 'target', permissions: [PERMISSION.UsersView] })
    if (!keepers.ok || !target.ok) throw new Error('not made')
    await control.grant('owner', 'ann', keepers.value.id)
    // Meanwhile the role gains a permission Ann does not hold
    const byId = roles.byId.bind(roles)
    roles.byId = async (id) => {
      const read = await byId(id)
      roles.roles.set(target.value.id, {
        ...(roles.roles.get(target.value.id) as StoredRole),
        permissions: [PERMISSION.BotsManage]
      })
      return read
    }

    expect(await control.updateRole('ann', target.value.id, { name: 'target', permissions: [] })).toEqual({
      ok: false,
      error: ACCESS_REFUSAL.NotHeld
    })
    expect(await control.grant('ann', 'ann', target.value.id)).toEqual({ ok: false, error: ACCESS_REFUSAL.NotHeld })
    expect(await control.deleteRole('ann', target.value.id)).toEqual({ ok: false, error: ACCESS_REFUSAL.NotHeld })
  })

  it('never changes or deletes the super-admin role, and keeps its last holder', async () => {
    const { roles, access: control, told } = setUp()
    await roles.grantFirst('owner', SUPER_ADMIN_ROLE_ID)

    expect(await control.updateRole('owner', SUPER_ADMIN_ROLE_ID, { name: 'x', permissions: [] })).toEqual({
      ok: false,
      error: ACCESS_REFUSAL.BuiltIn
    })
    expect(await control.deleteRole('owner', SUPER_ADMIN_ROLE_ID)).toEqual({ ok: false, error: ACCESS_REFUSAL.BuiltIn })
    expect(await control.revoke('owner', 'owner', SUPER_ADMIN_ROLE_ID)).toEqual({
      ok: false,
      error: ACCESS_REFUSAL.LastSuperAdmin
    })

    await control.grant('owner', 'ann', SUPER_ADMIN_ROLE_ID)
    const taken = await control.revoke('ann', 'owner', SUPER_ADMIN_ROLE_ID)
    expect(taken.ok && taken.value.roles).toEqual([])
    expect(await control.permissionsOf('owner')).toEqual([])
    expect(told.join('\n')).not.toContain('@')
  })

  it('answers a missing role or user, a name taken and a role deleted', async () => {
    const { roles, access: control } = setUp()
    await roles.grantFirst('owner', SUPER_ADMIN_ROLE_ID)
    const made = await control.createRole('owner', support)
    if (!made.ok) throw new Error('not made')

    expect(await control.createRole('owner', support)).toEqual({ ok: false, error: ACCESS_REFUSAL.NameTaken })
    const viewer = await control.createRole('owner', { name: 'viewer', permissions: [] })
    if (!viewer.ok) throw new Error('not made')
    expect(await control.updateRole('owner', viewer.value.id, support)).toEqual({
      ok: false,
      error: ACCESS_REFUSAL.NameTaken
    })
    const renamed = await control.updateRole('owner', viewer.value.id, {
      name: 'reader',
      permissions: [PERMISSION.PostsView]
    })
    expect(renamed.ok && renamed.value).toMatchObject({ name: 'reader', permissions: [PERMISSION.PostsView] })
    expect(await control.updateRole('owner', 'none', support)).toEqual({ ok: false, error: ACCESS_REFUSAL.NotFound })
    expect(await control.deleteRole('owner', 'none')).toEqual({ ok: false, error: ACCESS_REFUSAL.NotFound })
    expect(await control.grant('owner', 'nobody', made.value.id)).toEqual({ ok: false, error: ACCESS_REFUSAL.NotFound })
    expect(await control.grant('owner', 'ann', 'none')).toEqual({ ok: false, error: ACCESS_REFUSAL.NotFound })
    expect(await control.revoke('owner', 'ann', 'none')).toEqual({ ok: false, error: ACCESS_REFUSAL.NotFound })

    await control.grant('owner', 'ann', made.value.id)
    expect((await control.admins()).map((admin) => admin.id)).toEqual(['owner', 'ann'])
    expect(await control.deleteRole('owner', made.value.id)).toEqual({ ok: true, value: true })
    expect(await control.permissionsOf('ann')).toEqual([])
    expect((await control.list()).map((role) => role.name)).toEqual(['super-admin', 'reader'])
    expect(control.catalog()).toEqual(PERMISSIONS)
  })

  it('finds the one user of an email, and no one when no one or several have it', async () => {
    const { roles, access: control } = setUp()

    expect((await control.findAdmin('ann@example.com'))?.id).toBe('ann')
    expect(await control.findAdmin('zoe@example.com')).toBeNull()
    roles.users.set('ann2', { id: 'ann2', email: 'ann@example.com' })
    expect(await control.findAdmin('ann@example.com')).toBeNull()
  })

  it('makes the first super-admin of the one user of an email, once', async () => {
    const { roles, access: control } = setUp()

    expect(await control.firstSuperAdmin('zoe@example.com')).toEqual({
      ok: false,
      error: FIRST_SUPER_ADMIN_REFUSAL.NoUser
    })
    roles.users.set('ann2', { id: 'ann2', email: 'ann@example.com' })
    expect(await control.firstSuperAdmin('ann@example.com')).toEqual({
      ok: false,
      error: FIRST_SUPER_ADMIN_REFUSAL.Several
    })

    const made = await control.firstSuperAdmin('owner@example.com')
    expect(made.ok && made.value.roles.map((role) => role.name)).toEqual(['super-admin'])
    expect(await control.permissionsOf('owner')).toEqual(PERMISSIONS)
    expect(await control.firstSuperAdmin('bob@example.com')).toEqual({
      ok: false,
      error: FIRST_SUPER_ADMIN_REFUSAL.Exists
    })

    roles.roles.delete(SUPER_ADMIN_ROLE_ID)
    expect(await control.firstSuperAdmin('bob@example.com')).toEqual({
      ok: false,
      error: FIRST_SUPER_ADMIN_REFUSAL.Exists
    })
  })
})

function byCatalog(a: Permission, b: Permission): number {
  return PERMISSIONS.indexOf(a) - PERMISSIONS.indexOf(b)
}
