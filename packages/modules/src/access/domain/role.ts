import { PERMISSIONS, type Permission } from '@quaerentor/contracts'

/** The id of the super-admin role, which the migration of 13.1 makes (record 0005). */
export const SUPER_ADMIN_ROLE_ID = '00000000-0000-4000-8000-000000000001'

/** A role named by a user who holds it. */
export interface HeldRole {
  readonly id: string
  readonly name: string
}

/** A named set of permissions of the catalog; the super-admin role is built in and holds them all. */
export interface Role extends HeldRole {
  readonly permissions: readonly Permission[]
  readonly builtIn: boolean
  /** How many users hold it. */
  readonly holders: number
}

/** A user and the roles they hold. */
export interface Admin {
  readonly id: string
  readonly email: string | null
  readonly name: string | null
  readonly roles: readonly HeldRole[]
}

const CATALOG: ReadonlySet<string> = new Set(PERMISSIONS)

/** Whether a stored name is a permission of the catalog: a name the catalog no longer has gives nothing. */
export const isPermission = (name: string): name is Permission => CATALOG.has(name)

/** Every permission that any of the roles gives, in the catalog's order. */
export function permissionsOf(roles: readonly Pick<Role, 'permissions'>[]): readonly Permission[] {
  const given = new Set(roles.flatMap((role) => role.permissions))
  return PERMISSIONS.filter((permission) => given.has(permission))
}

/** Whether `held` covers every permission of `wanted`: nobody gives, takes or changes a permission they do not hold (record 0005). */
export const holdsAll = (held: readonly Permission[], wanted: readonly Permission[]): boolean =>
  wanted.every((permission) => held.includes(permission))
