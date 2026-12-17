// The roles and their holders in memory, for the tests of the access module.
import { PERMISSIONS, type Permission } from '@quaerentor/contracts'
import type { AccessRole } from '../../src/access/application/permissions.js'
import {
  type RoleDraft,
  type RoleRepository,
  ROLE_WRITE_FAILURE,
  type RoleWriteFailure
} from '../../src/access/application/role-repository.js'
import { type Admin, holdsAll, SUPER_ADMIN_ROLE_ID } from '../../src/access/domain/role.js'

export interface StoredRole {
  id: string
  name: string
  permissions: Permission[]
  builtIn: boolean
}

/** The roles and the users in memory, as the store keeps them. */
export class MemoryRoles implements RoleRepository {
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
    return { id: user.id, email: user.email, name: null, authenticator: false, roles }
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
