import { PERMISSIONS, type Permission } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import { type Admin, holdsAll, SUPER_ADMIN_ROLE_ID } from '../domain/role.js'
import { type AccessRole as Role, permissionsOf } from './permissions.js'
import { type RoleDraft, type RoleRepository, ROLE_WRITE_FAILURE } from './role-repository.js'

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

/** What is told of every change of the roles until the audit log keeps it (task 13.8): ids only, never an email. */
export interface AccessLog {
  log(message: string): void
}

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
    private readonly log: AccessLog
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
    this.log.log(`Role ${made.id} made by ${actorId}`)
    return succeeded(made)
  }

  async updateRole(actorId: string, roleId: string, draft: RoleDraft): Promise<Result<Role, AccessRefusal>> {
    const checked = await this.changeable(actorId, roleId, draft.permissions)
    if (!checked.ok) return checked
    const changed = await this.roles.update(roleId, draft)
    if (changed === ROLE_WRITE_FAILURE.NotFound) return failed(ACCESS_REFUSAL.NotFound)
    if (changed === ROLE_WRITE_FAILURE.NameTaken) return failed(ACCESS_REFUSAL.NameTaken)
    this.log.log(`Role ${roleId} changed by ${actorId}`)
    return succeeded(changed)
  }

  async deleteRole(actorId: string, roleId: string): Promise<Result<true, AccessRefusal>> {
    const checked = await this.changeable(actorId, roleId, [])
    if (!checked.ok) return checked
    if (!(await this.roles.delete(roleId))) return failed(ACCESS_REFUSAL.NotFound)
    this.log.log(`Role ${roleId} deleted by ${actorId}`)
    return succeeded(true)
  }

  admins(): Promise<readonly Admin[]> {
    return this.roles.admins()
  }

  /** The one user of an email, or none when no one or several have it. */
  async findAdmin(email: string): Promise<Admin | null> {
    const found = await this.roles.usersOf(email)
    return found.length === 1 ? (found[0] ?? null) : null
  }

  async grant(actorId: string, userId: string, roleId: string): Promise<Result<Admin, AccessRefusal>> {
    const role = await this.roles.byId(roleId)
    if (role === null || (await this.roles.admin(userId)) === null) return failed(ACCESS_REFUSAL.NotFound)
    if (!holdsAll(await this.permissionsOf(actorId), role.permissions)) return failed(ACCESS_REFUSAL.NotHeld)
    await this.roles.grant(userId, roleId, actorId, this.clock.now())
    this.log.log(`Role ${roleId} given to ${userId} by ${actorId}`)
    return this.adminNow(userId)
  }

  async revoke(actorId: string, userId: string, roleId: string): Promise<Result<Admin, AccessRefusal>> {
    const role = await this.roles.byId(roleId)
    if (role === null || (await this.roles.admin(userId)) === null) return failed(ACCESS_REFUSAL.NotFound)
    if (!holdsAll(await this.permissionsOf(actorId), role.permissions)) return failed(ACCESS_REFUSAL.NotHeld)
    if (!(await this.roles.revoke(userId, roleId, role.builtIn))) return failed(ACCESS_REFUSAL.LastSuperAdmin)
    this.log.log(`Role ${roleId} taken from ${userId} by ${actorId}`)
    return this.adminNow(userId)
  }

  /** Gives the super-admin role to the one user of an email, when no one holds it yet (the server's command, record 0005). */
  async firstSuperAdmin(email: string): Promise<Result<Admin, FirstSuperAdminRefusal>> {
    const role = await this.roles.byId(SUPER_ADMIN_ROLE_ID)
    if (role === null || role.holders > 0) return failed(FIRST_SUPER_ADMIN_REFUSAL.Exists)
    const users = await this.roles.usersOf(email)
    const [user] = users
    if (user === undefined) return failed(FIRST_SUPER_ADMIN_REFUSAL.NoUser)
    if (users.length > 1) return failed(FIRST_SUPER_ADMIN_REFUSAL.Several)
    await this.roles.grant(user.id, SUPER_ADMIN_ROLE_ID, null, this.clock.now())
    this.log.log(`The first super-admin is ${user.id}`)
    return succeeded({ ...user, roles: [...user.roles, { id: role.id, name: role.name }] })
  }

  /** A role the admin may change: not the super-admin, and every permission it gives before and after held by the admin. */
  private async changeable(
    actorId: string,
    roleId: string,
    after: readonly Permission[]
  ): Promise<Result<Role, AccessRefusal>> {
    const role = await this.roles.byId(roleId)
    if (role === null) return failed(ACCESS_REFUSAL.NotFound)
    if (role.builtIn) return failed(ACCESS_REFUSAL.BuiltIn)
    const held = await this.permissionsOf(actorId)
    if (!holdsAll(held, role.permissions) || !holdsAll(held, after)) return failed(ACCESS_REFUSAL.NotHeld)
    return succeeded(role)
  }

  private async adminNow(userId: string): Promise<Result<Admin, AccessRefusal>> {
    const admin = await this.roles.admin(userId)
    return admin === null ? failed(ACCESS_REFUSAL.NotFound) : succeeded(admin)
  }
}
