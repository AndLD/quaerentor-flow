import type { Permission } from '@quaerentor/contracts'
import type { Admin } from '../domain/role.js'
import type { AccessRole as Role } from './permissions.js'

/** A role as it is written: its name and its permissions. */
export interface RoleDraft {
  readonly name: string
  readonly permissions: readonly Permission[]
}

/** What a role's write may find: no such role, or another role with the name. */
export const ROLE_WRITE_FAILURE = { NotFound: 'not-found', NameTaken: 'name-taken' } as const

export type RoleWriteFailure = (typeof ROLE_WRITE_FAILURE)[keyof typeof ROLE_WRITE_FAILURE]

/** The roles and who holds which, in the store. */
export interface RoleRepository {
  list(): Promise<readonly Role[]>
  byId(id: string): Promise<Role | null>
  /** The roles a user holds, read from the store at each call so that a role taken away gives nothing at once. */
  rolesOf(userId: string): Promise<readonly Role[]>
  create(id: string, draft: RoleDraft, at: Date): Promise<Role | RoleWriteFailure>
  update(id: string, draft: RoleDraft): Promise<Role | RoleWriteFailure>
  delete(id: string): Promise<boolean>
  /** Every user who holds a role. */
  admins(): Promise<readonly Admin[]>
  /** A user with the roles they hold, or none for no such user. */
  admin(userId: string): Promise<Admin | null>
  /** The users of a confirmed email. */
  usersOf(email: string): Promise<readonly Admin[]>
  /** Gives a user a role; giving one they hold changes nothing. */
  grant(userId: string, roleId: string, by: string | null, at: Date): Promise<void>
  /**
   * Takes a role from a user, unless they are the last holder of a role that must keep one (the super-admin), checked and done in one
   * transaction that locks the role, so that two admins cannot take it from each other at once. `false` when it was the last.
   */
  revoke(userId: string, roleId: string, keepOne: boolean): Promise<boolean>
}
