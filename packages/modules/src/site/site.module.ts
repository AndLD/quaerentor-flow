import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import type { Clock, Logger } from '@quaerentor/kernel'
import { ACCESS_CONTROL, AccessModule, type AccessControl } from '../access/index.js'
import { AccountsModule, SESSIONS, type Sessions } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER } from '../nest/index.js'
import { NOTICES, type Notices } from '../notifications/index.js'
import { CONTENT_VISIBILITY, ContentVisibility } from './application/content-visibility.js'
import { MAINTENANCE_MODE, MaintenanceMode } from './application/maintenance-mode.js'
import { PrismaContentVisibilityRepository } from './infrastructure/prisma-content-visibility-repository.js'
import { PrismaMaintenanceRepository } from './infrastructure/prisma-maintenance-repository.js'
import { AdminContentController } from './interfaces/admin-content.controller.js'
import { ContentController } from './interfaces/content.controller.js'
import { AdminMaintenanceController, MaintenanceController } from './interfaces/maintenance.controller.js'
import { MaintenanceGuard } from './interfaces/maintenance.guard.js'

const createMaintenanceMode = (database: Database, notices: Notices, clock: Clock, logger: Logger): MaintenanceMode =>
  new MaintenanceMode(new PrismaMaintenanceRepository(database), notices, clock, logger)

/** The website's module (record 0002): which public content is visible (task 14.14), and the maintenance mode (task 14.6). */
@Module({
  imports: [AccountsModule, AccessModule],
  controllers: [ContentController, AdminContentController, MaintenanceController, AdminMaintenanceController],
  providers: [
    {
      provide: CONTENT_VISIBILITY,
      useFactory: (database: Database, sessions: Sessions, access: AccessControl, clock: Clock, logger: Logger) =>
        new ContentVisibility(new PrismaContentVisibilityRepository(database), sessions, access, clock, logger),
      inject: [DATABASE, SESSIONS, ACCESS_CONTROL, CLOCK, LOGGER]
    },
    { provide: MAINTENANCE_MODE, useFactory: createMaintenanceMode, inject: [DATABASE, NOTICES, CLOCK, LOGGER] },
    { provide: APP_GUARD, useClass: MaintenanceGuard }
  ]
})
export class SiteModule {}

/** The runner's part: the look at a scheduled maintenance, which the maintenance schedule runs every minute. */
@Module({
  providers: [
    { provide: MAINTENANCE_MODE, useFactory: createMaintenanceMode, inject: [DATABASE, NOTICES, CLOCK, LOGGER] }
  ],
  exports: [MAINTENANCE_MODE]
})
export class SiteRunnerModule {}
