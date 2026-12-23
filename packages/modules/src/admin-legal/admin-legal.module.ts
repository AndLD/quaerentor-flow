import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule, LEGAL_VERSION_BOOK, type LegalVersionBook } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { LEGAL_ADMIN, LegalAdminPages } from './application/legal-admin.js'
import { PrismaLegalAdminStore } from './infrastructure/prisma-legal-admin-store.js'
import { LegalAdminController } from './interfaces/legal-admin.controller.js'

/** The legal pages in the admin area (task 14.11): their versions, a new one published, and who accepted which. */
@Module({
  imports: [AccountsModule],
  controllers: [LegalAdminController],
  providers: [
    {
      provide: LEGAL_ADMIN,
      useFactory: (book: LegalVersionBook, database: Database, clock: Clock) =>
        new LegalAdminPages(book, new PrismaLegalAdminStore(database), clock),
      inject: [LEGAL_VERSION_BOOK, DATABASE, CLOCK]
    }
  ]
})
export class AdminLegalModule {}
