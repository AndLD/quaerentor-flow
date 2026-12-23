import { Module } from '@nestjs/common'
import type { Clock, Logger } from '@quaerentor/kernel'
import { AccountsModule, LEGAL_VERSION_BOOK, type LegalVersionBook } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER } from '../nest/index.js'
import { NOTICES, type Notices } from '../notifications/index.js'
import { LEGAL_ADMIN, LegalAdminPages } from './application/legal-admin.js'
import { LegalChangeNotices } from './application/legal-change-notices.js'
import { PrismaLegalAdminStore } from './infrastructure/prisma-legal-admin-store.js'
import { LegalAdminController } from './interfaces/legal-admin.controller.js'

/** The legal pages in the admin area (task 14.11): their versions, a new one published (and told to the users), and who accepted which. */
@Module({
  imports: [AccountsModule],
  controllers: [LegalAdminController],
  providers: [
    {
      provide: LEGAL_ADMIN,
      useFactory: (book: LegalVersionBook, database: Database, clock: Clock, notices: Notices, logger: Logger) =>
        new LegalAdminPages(book, new PrismaLegalAdminStore(database), clock, new LegalChangeNotices(notices, logger)),
      inject: [LEGAL_VERSION_BOOK, DATABASE, CLOCK, NOTICES, LOGGER]
    }
  ]
})
export class AdminLegalModule {}
