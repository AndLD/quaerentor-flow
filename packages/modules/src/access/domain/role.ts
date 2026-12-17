/** The id of the super-admin role, which the migration of 13.1 makes (record 0005). */
export const SUPER_ADMIN_ROLE_ID = '00000000-0000-4000-8000-000000000001'

/** A role named by a user who holds it. */
export interface HeldRole {
  readonly id: string
  readonly name: string
}

/** A named set of permissions of the catalog, `Name` the names of the catalog; the super-admin role is built in and holds them all. */
export interface Role<Name extends string = string> extends HeldRole {
  readonly permissions: readonly Name[]
  readonly builtIn: boolean
  /** How many users hold it. */
  readonly holders: number
}

/** A user and the roles they hold. */
export interface Admin {
  readonly id: string
  readonly email: string | null
  readonly name: string | null
  /** Whether the user has an authenticator app, as the service last saw it: the admin area opens to no one without one (record 0005). */
  readonly authenticator: boolean
  readonly roles: readonly HeldRole[]
}

/** Whether `held` covers every permission of `wanted`: nobody gives, takes or changes a permission they do not hold (record 0005). */
export const holdsAll = <Name extends string>(held: readonly Name[], wanted: readonly Name[]): boolean =>
  wanted.every((permission) => held.includes(permission))
