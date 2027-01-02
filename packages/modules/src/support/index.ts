// The public entry of the module `support`: each half exports what the other modules and the apps take from its own module file.
export { SupportModule } from './support.module.js'
export * from './reports.module.js'
export * from './incidents.module.js'
export * from './support-admin.module.js'
export { SUPPORT_ADMIN_REPORTS, SupportAdminReports } from './application/support-admin-reports.js'
