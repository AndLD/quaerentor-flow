import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, Logger, Notifier } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER, NOTIFIER } from '../nest/index.js'
import { DATA_REQUEST_TESTS, DataRequestTests, testsPerDayOf } from './application/data-request-tests.js'
import { DataRequestLedger } from './application/data-request-ledger.js'
import { DATA_REQUESTS, DataRequests } from './application/data-requests.js'
import { createUserLimits } from '../plans/index.js'
import { HtmlPageReader } from './infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from './infrastructure/data-requests/https-guarded-fetcher.js'
import { PrismaDataRequestDays } from './infrastructure/data-requests/prisma-data-request-days.js'
import { PrismaBlockedDomains } from './infrastructure/data-requests/prisma-blocked-domains.js'
import { PrismaDataRequestTestRepository } from './infrastructure/data-requests/prisma-data-request-test-repository.js'
import type { RequestsOver } from './infrastructure/outside/remote-transport.js'

/** The token of the guarded request over the steps of a fetching server (28.4), among the providers. */
export const REQUESTS_OVER = Symbol('RequestsOver')

/** The users' data requests under their guards, with the daily limit of their tests (11.10): the API's and the runner's. */
@Module({
  providers: [
    {
      provide: DATA_REQUESTS,
      useFactory: (database: Database, clock: Clock, log: Logger, notifier: Notifier) =>
        new DataRequests(
          new HttpsGuardedFetcher(),
          new PrismaBlockedDomains(database),
          new HtmlPageReader(),
          log,
          new DataRequestLedger(new PrismaDataRequestDays(database), notifier, clock, log)
        ),
      inject: [DATABASE, CLOCK, LOGGER, NOTIFIER]
    },
    {
      // The same guarded request, its steps taken by a fetching server instead of this process: the block list, the ledger and the redirects are this process's
      provide: REQUESTS_OVER,
      useFactory:
        (database: Database, clock: Clock, log: Logger, notifier: Notifier): RequestsOver =>
        (steps) =>
          new DataRequests(
            steps,
            new PrismaBlockedDomains(database),
            new HtmlPageReader(),
            log,
            new DataRequestLedger(new PrismaDataRequestDays(database), notifier, clock, log)
          ),
      inject: [DATABASE, CLOCK, LOGGER, NOTIFIER]
    },
    {
      provide: DATA_REQUEST_TESTS,
      useFactory: (requests: DataRequests, database: Database, clock: Clock) =>
        new DataRequestTests(
          requests,
          new PrismaDataRequestTestRepository(database, randomUUID),
          testsPerDayOf(createUserLimits(database, clock)),
          clock
        ),
      inject: [DATA_REQUESTS, DATABASE, CLOCK]
    }
  ],
  exports: [DATA_REQUESTS, DATA_REQUEST_TESTS, REQUESTS_OVER]
})
export class DataRequestTestsModule {}
