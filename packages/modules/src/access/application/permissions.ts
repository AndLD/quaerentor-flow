import { PERMISSIONS, type Permission } from '@quaerentor/contracts'
import type { Role } from '../domain/role.js'

/** A role whose permissions are names of the catalog. */
export type AccessRole = Role<Permission>

const CATALOG: ReadonlySet<string> = new Set(PERMISSIONS)

/** Whether a stored name is a permission of the catalog: a name the catalog no longer has gives nothing. */
export const isPermission = (name: string): name is Permission => CATALOG.has(name)

/** Every permission that any of the roles gives, in the catalog's order. */
export function permissionsOf(roles: readonly Pick<AccessRole, 'permissions'>[]): readonly Permission[] {
  const given = new Set(roles.flatMap((role) => role.permissions))
  return PERMISSIONS.filter((permission) => given.has(permission))
}
