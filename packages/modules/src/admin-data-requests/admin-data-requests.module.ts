import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { DATA_REQUESTS_ADMIN, DataRequestsAdmin } from './application/data-requests-admin.js'
import { PrismaDataRequestsAdminStore } from './infrastructure/prisma-data-requests-admin-store.js'
import { AdminDataRequestsController } from './interfaces/admin-data-requests.controller.js'

/** The users' data requests in the admin area (task 13.10): the domains they call, their failures, and the global block list. */
@Module({
  controllers: [AdminDataRequestsController],
  providers: [
    {
      provide: DATA_REQUESTS_ADMIN,
      useFactory: (database: Database, clock: Clock) =>
        new DataRequestsAdmin(new PrismaDataRequestsAdminStore(database), clock),
      inject: [DATABASE, CLOCK]
    }
  ]
})
export class AdminDataRequestsModule {}
