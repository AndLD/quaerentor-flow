import { PERMISSION, PERMISSIONS, type Permission } from '@quaerentor/contracts'
import {
  ACCESS_REFUSAL,
  AccessControl,
  FIRST_SUPER_ADMIN_REFUSAL
} from '../../../src/access/application/access-control.js'
import type { AuditedAction, AuditLog } from '../../../src/access/application/audit-log.js'
import { isPermission, permissionsOf } from '../../../src/access/application/permissions.js'
import { holdsAll, SUPER_ADMIN_ROLE_ID } from '../../../src/access/domain/role.js'
import { MemoryRoles, type StoredRole } from '../../support/memory-roles.js'

const clock = { now: () => new Date('2026-12-17T10:00:00Z') }

function setUp(): { roles: MemoryRoles; access: AccessControl; told: AuditedAction[] } {
  const roles = new MemoryRoles()
  for (const name of ['owner', 'ann', 'bob']) roles.users.set(name, { id: name, email: `${name}@example.com` })
  let next = 0
  const told: AuditedAction[] = []
  const access = new AccessControl(roles, clock, () => `role-${String((next += 1))}`, {
    record: (action: AuditedAction) => {
      told.push(action)
      return Promise.resolve()
    }
  } as unknown as AuditLog)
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
    expect(JSON.stringify(told)).not.toContain('@')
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

  it('notes a grant and a revoke only when they change what a user holds', async () => {
    const { access: control } = setUp()
    await control.firstSuperAdmin('owner@example.com')
    const made = await control.createRole('owner', { name: 'viewer', permissions: [PERMISSION.PostsView] })
    const role = made.ok ? made.value.id : ''
    let changes = 0
    const changed = (): void => {
      changes += 1
    }

    await control.revoke('owner', 'ann', role, changed)
    await control.grant('owner', 'ann', role, changed)
    await control.grant('owner', 'ann', role, changed)
    await control.revoke('owner', 'ann', role, changed)

    expect(changes).toBe(2)
  })

  it('names the holders of a permission', async () => {
    const { access: control } = setUp()
    await control.firstSuperAdmin('owner@example.com')

    const made = await control.createRole('owner', { name: 'viewer', permissions: [PERMISSION.PostsView] })
    if (made.ok) await control.grant('owner', 'ann', made.value.id)

    expect(await control.holdersOf(PERMISSION.PostsView)).toEqual(['owner', 'ann'])
    expect(await control.holdersOf(PERMISSION.RolesManage)).toEqual(['owner'])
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
