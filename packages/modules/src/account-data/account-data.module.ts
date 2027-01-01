import { Logger, Module } from '@nestjs/common'
import type { Clock, JobQueue, Notifier } from '@quaerentor/kernel'
import { FILE_STORAGE, IDENTITY, SESSIONS, type FileStorage, type Identity, type Sessions } from '../accounts/index.js'
import { AccountsModule } from '../accounts/index.js'
import { BillingModule, SUBSCRIPTIONS, type Subscriptions, TEST_SUBSCRIPTIONS } from '../billing/index.js'
import { BOTS, type Bots, BotsModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, JOB_QUEUE, NOTIFIER } from '../nest/index.js'
import { ACCOUNT_DELETIONS, AccountDeletions } from './application/account-deletions.js'
import { ACCOUNT_ERASURE, AccountErasure } from './application/account-erasure.js'
import { DATA_EXPORTS, DataExports } from './application/data-exports.js'
import { PrismaDataExportReader } from './infrastructure/prisma-data-export-reader.js'
import { PrismaDeletionRepository } from './infrastructure/prisma-deletion-repository.js'
import { PrismaErasureStore } from './infrastructure/prisma-erasure-store.js'
import { AccountDataController } from './interfaces/account-data.controller.js'
import { AccountErasureConsumer } from './interfaces/account-erasure.consumer.js'

/**
 * The API's part of the data of an account (task 12.18): its export, the deletion that waits 30 days, and the erasure after them. It imports
 * the accounts, the bots and the runs, which `accounts` cannot do (the bots import it).
 */
@Module({
  imports: [AccountsModule, BotsModule, BillingModule],
  controllers: [AccountDataController],
  providers: [
    {
      provide: DATA_EXPORTS,
      useFactory: (database: Database, clock: Clock) => new DataExports(new PrismaDataExportReader(database), clock),
      inject: [DATABASE, CLOCK]
    },
    {
      provide: ACCOUNT_DELETIONS,
      useFactory: (
        database: Database,
        bots: Bots,
        sessions: Sessions,
        identity: Identity,
        clock: Clock,
        live: Subscriptions,
        test: Subscriptions
      ) =>
        new AccountDeletions(
          new PrismaDeletionRepository(database),
          bots,
          sessions,
          identity,
          clock,
          new Logger(AccountDeletions.name),
          // The live store first: a refusal there refuses the deletion; a test subscription of an admin is ended with it (17.15)
          {
            endForDeletion: async (userId) => {
              await live.endForDeletion(userId)
              await test.endForDeletion(userId)
            }
          }
        ),
      inject: [DATABASE, BOTS, SESSIONS, IDENTITY, CLOCK, SUBSCRIPTIONS, TEST_SUBSCRIPTIONS]
    },
    {
      provide: ACCOUNT_ERASURE,
      useFactory: (
        database: Database,
        identity: Identity,
        files: FileStorage,
        queue: JobQueue,
        clock: Clock,
        notifier: Notifier
      ) =>
        new AccountErasure(
          new PrismaDeletionRepository(database),
          new PrismaErasureStore(database),
          identity,
          files,
          queue,
          clock,
          new Logger(AccountErasure.name),
          notifier
        ),
      inject: [DATABASE, IDENTITY, FILE_STORAGE, JOB_QUEUE, CLOCK, NOTIFIER]
    },
    AccountErasureConsumer
  ],
  exports: [ACCOUNT_DELETIONS, ACCOUNT_ERASURE]
})
export class AccountDataModule {}
