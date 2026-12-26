import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { ACCESS_CONTROL, AccessControl } from './application/access-control.js'
import { AUDIT_LOG, AuditLog } from './application/audit-log.js'
import { PrismaAuditRepository } from './infrastructure/prisma-audit-repository.js'
import { AuditController } from './interfaces/audit.controller.js'
import { Auditing } from './interfaces/audited.js'
import { PrismaRoleRepository } from './infrastructure/prisma-role-repository.js'
import { AdminsController } from './interfaces/admins.controller.js'
import { OwnAccessController } from './interfaces/own-access.controller.js'
import { Permitted } from './interfaces/permitted.guard.js'
import { RolesController } from './interfaces/roles.controller.js'

/** The audit log over a store. */
const createAuditLog = (database: Database, clock: Clock): AuditLog =>
  new AuditLog(new PrismaAuditRepository(database), clock, randomUUID)

/** The roles of the admin area over a store, as the API and the server's command make them. */
export const createAccessControl = (database: Database, clock: Clock): AccessControl =>
  new AccessControl(new PrismaRoleRepository(database), clock, randomUUID, createAuditLog(database, clock))

/**
 * The access of the admins (record 0005): the roles and who holds which, and the guard of every route of the API, which lets a route that
 * names a permission through to the users who hold it and closes a route of the admin area that names none. And the audit log of what the
 * admins do (task 13.8), written for every handler that names its action.
 */
@Module({
  imports: [AccountsModule],
  controllers: [OwnAccessController, RolesController, AdminsController, AuditController],
  providers: [
    {
      provide: ACCESS_CONTROL,
      useFactory: (database: Database, clock: Clock) => createAccessControl(database, clock),
      inject: [DATABASE, CLOCK]
    },
    { provide: AUDIT_LOG, useFactory: createAuditLog, inject: [DATABASE, CLOCK] },
    { provide: APP_GUARD, useClass: Permitted },
    { provide: APP_INTERCEPTOR, useClass: Auditing }
  ],
  exports: [ACCESS_CONTROL, AUDIT_LOG]
})
export class AccessModule {}
