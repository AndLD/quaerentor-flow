import { randomUUID } from 'node:crypto'
import { Logger, Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { ACCESS_CONTROL, AccessControl, type AccessLog } from './application/access-control.js'
import { PrismaRoleRepository } from './infrastructure/prisma-role-repository.js'
import { AdminsController } from './interfaces/admins.controller.js'
import { OwnAccessController } from './interfaces/own-access.controller.js'
import { Permitted } from './interfaces/permitted.guard.js'
import { RolesController } from './interfaces/roles.controller.js'

/** The roles of the admin area over a store, as the API and the server's command make them. */
export const createAccessControl = (database: Database, clock: Clock, log: AccessLog): AccessControl =>
  new AccessControl(new PrismaRoleRepository(database), clock, randomUUID, log)

/**
 * The access of the admins (record 0005): the roles and who holds which, and the guard of every route of the API, which lets a route that
 * names a permission through to the users who hold it and closes a route of the admin area that names none.
 */
@Module({
  imports: [AccountsModule],
  controllers: [OwnAccessController, RolesController, AdminsController],
  providers: [
    {
      provide: ACCESS_CONTROL,
      useFactory: (database: Database, clock: Clock) =>
        createAccessControl(database, clock, new Logger(AccessControl.name)),
      inject: [DATABASE, CLOCK]
    },
    { provide: APP_GUARD, useClass: Permitted }
  ],
  exports: [ACCESS_CONTROL]
})
export class AccessModule {}
