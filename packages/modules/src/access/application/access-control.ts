import { AUDIT_ACTION, AUDIT_TARGET, PERMISSIONS, type Permission } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import { type Admin, holdsAll, SUPER_ADMIN_ROLE_ID } from '../domain/role.js'
import type { AuditLog } from './audit-log.js'
import { type AccessRole as Role, permissionsOf } from './permissions.js'
import { type RoleDraft, type RoleRepository, ROLE_WRITE_FAILURE, type RoleWriteFailure } from './role-repository.js'

export const ACCESS_CONTROL = Symbol('AccessControl')

/** Why a change of the roles was refused. */
export const ACCESS_REFUSAL = {
  NotFound: 'not-found',
  /** The change gives or takes a permission the admin does not hold. */
  NotHeld: 'not-held',
  /** The super-admin role, never changed or deleted. */
  BuiltIn: 'built-in',
  NameTaken: 'name-taken',
  /** The super-admin role taken from its last holder. */
  LastSuperAdmin: 'last-super-admin'
} as const

export type AccessRefusal = (typeof ACCESS_REFUSAL)[keyof typeof ACCESS_REFUSAL]

/** Why the first super-admin was not made. */
export const FIRST_SUPER_ADMIN_REFUSAL = {
  /** Someone holds the role already: after the first, only an admin gives it. */
  Exists: 'exists',
  /** No user has the email: the person signs up and signs in once first. */
  NoUser: 'no-user',
  /** More than one user has the email. */
  Several: 'several'
} as const

export type FirstSuperAdminRefusal = (typeof FIRST_SUPER_ADMIN_REFUSAL)[keyof typeof FIRST_SUPER_ADMIN_REFUSAL]

const REFUSAL_OF_WRITE: Readonly<Record<RoleWriteFailure, AccessRefusal>> = {
  [ROLE_WRITE_FAILURE.NotFound]: ACCESS_REFUSAL.NotFound,
  [ROLE_WRITE_FAILURE.NameTaken]: ACCESS_REFUSAL.NameTaken,
  [ROLE_WRITE_FAILURE.NotHeld]: ACCESS_REFUSAL.NotHeld,
  [ROLE_WRITE_FAILURE.LastHolder]: ACCESS_REFUSAL.LastSuperAdmin
}

const refusalOf = (failure: RoleWriteFailure): AccessRefusal => REFUSAL_OF_WRITE[failure]

/** A user's roles and every permission they give. */
export interface OwnAccess {
  readonly roles: readonly Role[]
  readonly permissions: readonly Permission[]
}

/**
 * The roles of the admin area and who holds which (record 0005): a user may do what any of their roles allows, read from the store at each
 * request; nobody gives, takes or changes a permission they do not hold; the super-admin role is never changed, and its last holder keeps it.
 */
export class AccessControl {
  constructor(
    private readonly roles: RoleRepository,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly audit: AuditLog
  ) {}

  async accessOf(userId: string): Promise<OwnAccess> {
    const roles = await this.roles.rolesOf(userId)
    return { roles, permissions: permissionsOf(roles) }
  }

  async permissionsOf(userId: string): Promise<readonly Permission[]> {
    return (await this.accessOf(userId)).permissions
  }

  catalog(): readonly Permission[] {
    return PERMISSIONS
  }

  list(): Promise<readonly Role[]> {
    return this.roles.list()
  }

  async createRole(actorId: string, draft: RoleDraft): Promise<Result<Role, AccessRefusal>> {
    if (!holdsAll(await this.permissionsOf(actorId), draft.permissions)) return failed(ACCESS_REFUSAL.NotHeld)
    const made = await this.roles.create(this.newId(), draft, this.clock.now())
    if (typeof made === 'string') return failed(ACCESS_REFUSAL.NameTaken)
    return succeeded(made)
  }

  async updateRole(actorId: string, roleId: string, draft: RoleDraft): Promise<Result<Role, AccessRefusal>> {
    const checked = await this.changeable(actorId, roleId, draft.permissions)
    if (!checked.ok) return checked
    const changed = await this.roles.update(roleId, draft, checked.value)
    if (typeof changed === 'string') return failed(refusalOf(changed))
    return succeeded(changed)
  }

  async deleteRole(actorId: string, roleId: string): Promise<Result<true, AccessRefusal>> {
    const checked = await this.changeable(actorId, roleId, [])
    if (!checked.ok) return checked
    const deleted = await this.roles.delete(roleId, checked.value)
    if (deleted !== true) return failed(refusalOf(deleted))
    return succeeded(true)
  }

  admins(): Promise<readonly Admin[]> {
    return this.roles.admins()
  }

  /** The ids of the admins whose roles give a permission: who an event that needs it is told to. */
  async holdersOf(permission: Permission): Promise<readonly string[]> {
    const [admins, roles] = await Promise.all([this.roles.admins(), this.roles.list()])
    const giving = new Set(roles.filter((role) => role.permissions.includes(permission)).map((role) => role.id))
    return admins.filter((admin) => admin.roles.some((role) => giving.has(role.id))).map((admin) => admin.id)
  }

  /** The one user of an email, or none when no one or several have it. */
  async findAdmin(email: string): Promise<Admin | null> {
    const found = await this.roles.usersOf(email)
    return found.length === 1 ? (found[0] ?? null) : null
  }

  async grant(
    actorId: string,
    userId: string,
    roleId: string,
    changed: () => void = () => undefined
  ): Promise<Result<Admin, AccessRefusal>> {
    const before = await this.roles.admin(userId)
    if (before === null) return failed(ACCESS_REFUSAL.NotFound)
    const granted = await this.roles.grant(userId, roleId, actorId, this.clock.now(), await this.permissionsOf(actorId))
    if (granted !== true) return failed(refusalOf(granted))
    if (!before.roles.some((role) => role.id === roleId)) changed()
    return this.adminNow(userId)
  }

  async revoke(
    actorId: string,
    userId: string,
    roleId: string,
    changed: () => void = () => undefined
  ): Promise<Result<Admin, AccessRefusal>> {
    const before = await this.roles.admin(userId)
    if (before === null) return failed(ACCESS_REFUSAL.NotFound)
    const revoked = await this.roles.revoke(userId, roleId, await this.permissionsOf(actorId))
    if (revoked !== true) return failed(refusalOf(revoked))
    if (before.roles.some((role) => role.id === roleId)) changed()
    return this.adminNow(userId)
  }

  /** Gives the super-admin role to the one user of an email, when no one holds it yet (the server's command, record 0005). */
  async firstSuperAdmin(email: string): Promise<Result<Admin, FirstSuperAdminRefusal>> {
    const users = await this.roles.usersOf(email)
    const [user] = users
    if (user === undefined) return failed(FIRST_SUPER_ADMIN_REFUSAL.NoUser)
    if (users.length > 1) return failed(FIRST_SUPER_ADMIN_REFUSAL.Several)
    if (!(await this.roles.grantFirst(user.id, SUPER_ADMIN_ROLE_ID, this.clock.now()))) {
      return failed(FIRST_SUPER_ADMIN_REFUSAL.Exists)
    }
    await this.audit.record({
      actorId: null,
      action: AUDIT_ACTION.AdminFirstSuperAdmin,
      target: { type: AUDIT_TARGET.User, id: user.id },
      change: { roleId: SUPER_ADMIN_ROLE_ID }
    })
    const made = await this.roles.admin(user.id)
    return succeeded(made ?? user)
  }

  /** A role the admin may change: not the super-admin, and every permission it gives after held by the admin; answers what they hold. */
  private async changeable(
    actorId: string,
    roleId: string,
    after: readonly Permission[]
  ): Promise<Result<readonly Permission[], AccessRefusal>> {
    const role = await this.roles.byId(roleId)
    if (role === null) return failed(ACCESS_REFUSAL.NotFound)
    if (role.builtIn) return failed(ACCESS_REFUSAL.BuiltIn)
    const held = await this.permissionsOf(actorId)
    // The role as it is now is checked again by the store, under its lock
    if (!holdsAll(held, after)) return failed(ACCESS_REFUSAL.NotHeld)
    return succeeded(held)
  }

  private async adminNow(userId: string): Promise<Result<Admin, AccessRefusal>> {
    const admin = await this.roles.admin(userId)
    return admin === null ? failed(ACCESS_REFUSAL.NotFound) : succeeded(admin)
  }
}
