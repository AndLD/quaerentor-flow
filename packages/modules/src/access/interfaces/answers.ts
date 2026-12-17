import type { Admin as AdminAnswer, Role as RoleAnswer } from '@quaerentor/contracts'
import type { AccessRole as Role } from '../application/permissions.js'
import type { Admin } from '../domain/role.js'

export const roleAnswer = ({ id, name, permissions, builtIn, holders }: Role): RoleAnswer => ({
  id,
  name,
  permissions: [...permissions],
  builtIn,
  holders
})

export const adminAnswer = ({ id, email, name, authenticator, roles }: Admin): AdminAnswer => ({
  id,
  email,
  name,
  authenticator,
  roles: roles.map((role) => ({ id: role.id, name: role.name }))
})
