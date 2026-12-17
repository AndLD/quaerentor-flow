export { AccessModule, createAccessControl } from './access.module.js'
export {
  ACCESS_CONTROL,
  ACCESS_REFUSAL,
  AccessControl,
  FIRST_SUPER_ADMIN_REFUSAL,
  type AccessLog,
  type AccessRefusal,
  type FirstSuperAdminRefusal
} from './application/access-control.js'
export { type AccessRole } from './application/permissions.js'
export { SUPER_ADMIN_ROLE_ID, type Admin } from './domain/role.js'
export { ADMIN_PATH, isAdminRoute, Permitted, Requires, requiredOf } from './interfaces/permitted.guard.js'
