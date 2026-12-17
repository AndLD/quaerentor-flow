import type { Permission } from '@quaerentor/contracts'
import type { Admin } from '../domain/role.js'
import type { AccessRole as Role } from './permissions.js'

/** A role as it is written: its name and its permissions. */
export interface RoleDraft {
  readonly name: string
  readonly permissions: readonly Permission[]
}

/** Why the store refused a role's write. */
export const ROLE_WRITE_FAILURE = {
  NotFound: 'not-found',
  NameTaken: 'name-taken',
  /** The role gives a permission the admin does not hold, as the locked role has it. */
  NotHeld: 'not-held',
  /** The role that must keep a holder taken from its last. */
  LastHolder: 'last-holder'
} as const

export type RoleWriteFailure = (typeof ROLE_WRITE_FAILURE)[keyof typeof ROLE_WRITE_FAILURE]

/** The roles and who holds which, in the store. */
export interface RoleRepository {
  list(): Promise<readonly Role[]>
  byId(id: string): Promise<Role | null>
  /** The roles a user holds, read from the store at each call so that a role taken away gives nothing at once. */
  rolesOf(userId: string): Promise<readonly Role[]>
  create(id: string, draft: RoleDraft, at: Date): Promise<Role | RoleWriteFailure>
  /**
   * The writes below lock the role and check it in the same transaction: each is refused with `NotHeld` when the role, as it is then,
   * gives a permission that `within` (the admin's) lacks, and the built-in role is never updated or deleted (`NotFound`).
   */
  update(id: string, draft: RoleDraft, within: readonly Permission[]): Promise<Role | RoleWriteFailure>
  delete(id: string, within: readonly Permission[]): Promise<true | RoleWriteFailure>
  /** Every user who holds a role. */
  admins(): Promise<readonly Admin[]>
  /** A user with the roles they hold, or none for no such user. */
  admin(userId: string): Promise<Admin | null>
  /** The users of a confirmed email. */
  usersOf(email: string): Promise<readonly Admin[]>
  /** Gives a user a role; giving one they hold changes nothing. */
  grant(
    userId: string,
    roleId: string,
    by: string,
    at: Date,
    within: readonly Permission[]
  ): Promise<true | RoleWriteFailure>
  /** Gives the role to its first holder, in one transaction that finds it has none; `false` when it has one. */
  grantFirst(userId: string, roleId: string, at: Date): Promise<boolean>
  /** Takes a role from a user, unless it is the built-in role and they are its last holder (`LastHolder`). */
  revoke(userId: string, roleId: string, within: readonly Permission[]): Promise<true | RoleWriteFailure>
}
