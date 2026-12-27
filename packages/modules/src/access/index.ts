export { AccessModule, createAccessControl } from './access.module.js'
export {
  ACCESS_CONTROL,
  ACCESS_REFUSAL,
  AccessControl,
  FIRST_SUPER_ADMIN_REFUSAL,
  type AccessRefusal,
  type FirstSuperAdminRefusal
} from './application/access-control.js'
export { type AccessRole } from './application/permissions.js'
export { SUPER_ADMIN_ROLE_ID, type Admin } from './domain/role.js'
export {
  ADMIN_PATH,
  HeldPermissions,
  isAdminRoute,
  routeSegmentsOf,
  Permitted,
  Requires,
  requiredOf
} from './interfaces/permitted.guard.js'
export { AUDIT_LOG, AUDIT_PAGE_SIZE, AuditLog, type AuditedAction, type AuditPage } from './application/audit-log.js'
export {
  Audited,
  auditedOf,
  AuditRefusal,
  type AuditRefuser,
  AuditNote,
  type Audit,
  type AuditedCall,
  type AuditedTarget,
  type AuditedTargets,
  type AuditNoter
} from './interfaces/audited.js'
