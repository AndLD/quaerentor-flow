import { Module } from '@nestjs/common'
import type { Clock, Notifier } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, NOTIFIER } from '../nest/index.js'
import { SUPPORT_ADMIN_REPORTS, SupportAdminReports } from './application/support-admin-reports.js'
import { SUPPORT_ADMIN_STORE, type SupportAdminStore } from './application/support-admin-store.js'
import { PrismaSupportAdminStore } from './infrastructure/prisma-support-admin-store.js'
import { SupportAdminController } from './interfaces/support-admin.controller.js'
import { IncidentsModule } from './incidents.module.js'

/**
 * The admins' board of support (task 18.4): the reports with their answers and statuses, and the incidents with their severity and the clean-up. The files of
 * `support` named `support-admin*` are its; the answer and the status each have one use case, in `SupportAdminReports`, where what tells the user starts (18.6).
 */
@Module({
  imports: [IncidentsModule],
  controllers: [SupportAdminController],
  providers: [
    {
      provide: SUPPORT_ADMIN_STORE,
      useFactory: (database: Database) => new PrismaSupportAdminStore(database),
      inject: [DATABASE]
    },
    {
      provide: SUPPORT_ADMIN_REPORTS,
      useFactory: (store: SupportAdminStore, clock: Clock, notifier: Notifier) =>
        new SupportAdminReports(store, clock, notifier),
      inject: [SUPPORT_ADMIN_STORE, CLOCK, NOTIFIER]
    }
  ],
  exports: [SUPPORT_ADMIN_REPORTS]
})
export class SupportAdminModule {}
