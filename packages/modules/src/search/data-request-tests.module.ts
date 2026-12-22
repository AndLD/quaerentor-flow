import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, Logger } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER } from '../nest/index.js'
import { DATA_REQUEST_TESTS, DataRequestTests } from './application/data-request-tests.js'
import { DATA_REQUESTS, DataRequests } from './application/data-requests.js'
import { createUserLimits } from '../plans/index.js'
import { HtmlPageReader } from './infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from './infrastructure/data-requests/https-guarded-fetcher.js'
import { PrismaBlockedDomains } from './infrastructure/data-requests/prisma-blocked-domains.js'
import { PrismaDataRequestTestRepository } from './infrastructure/data-requests/prisma-data-request-test-repository.js'

/** The users' data requests under their guards, with the daily limit of their tests (11.10): the API's and the runner's. */
@Module({
  providers: [
    {
      provide: DATA_REQUESTS,
      useFactory: (database: Database, log: Logger) =>
        new DataRequests(new HttpsGuardedFetcher(), new PrismaBlockedDomains(database), new HtmlPageReader(), log),
      inject: [DATABASE, LOGGER]
    },
    {
      provide: DATA_REQUEST_TESTS,
      useFactory: (requests: DataRequests, database: Database, clock: Clock) =>
        new DataRequestTests(
          requests,
          new PrismaDataRequestTestRepository(database, randomUUID),
          async (userId) => (await createUserLimits(database, clock).limitsOf(userId)).dataRequestTestsPerDay,
          clock
        ),
      inject: [DATA_REQUESTS, DATABASE, CLOCK]
    }
  ],
  exports: [DATA_REQUESTS, DATA_REQUEST_TESTS]
})
export class DataRequestTestsModule {}
