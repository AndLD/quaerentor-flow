import { Logger, Module } from '@nestjs/common'
import type { Clock, Notifier } from '@quaerentor/kernel'
import { AccessModule } from '../access/index.js'
import { AccountsModule, FILE_STORAGE, type FileStorage } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, NOTIFIER } from '../nest/index.js'
import { REPORTS, Reports } from './application/reports.js'
import { PrismaReportStore } from './infrastructure/prisma-report-store.js'
import { ReportFilesController } from './interfaces/report-files.controller.js'
import { ReportsController } from './interfaces/reports.controller.js'

/**
 * The users' reports (task 18.2): the form of the cabinet, "My reports", and their part of the export and the deletion of an account. This file
 * and the files of `support` named `report*` are 18.2's, so that it is built beside the incidents (18.3) with no file of both.
 */
@Module({
  imports: [AccountsModule, AccessModule],
  controllers: [ReportsController, ReportFilesController],
  providers: [
    {
      provide: REPORTS,
      useFactory: (database: Database, files: FileStorage, clock: Clock, notifier: Notifier): Reports => {
        const log = new Logger(Reports.name)
        return new Reports(
          new PrismaReportStore(database),
          files,
          clock,
          {
            warn: (message) => {
              log.warn(message)
            }
          },
          notifier
        )
      },
      inject: [DATABASE, FILE_STORAGE, CLOCK, NOTIFIER]
    }
  ],
  exports: [REPORTS]
})
export class SupportReportsModule {}
