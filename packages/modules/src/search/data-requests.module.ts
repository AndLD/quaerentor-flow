import { Module } from '@nestjs/common'
import type { Clock, Logger, Notifier } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER, NOTIFIER, TAVILY_API_URL } from '../nest/index.js'
import { DataRequestLedger } from './application/data-request-ledger.js'
import { DATA_REQUESTS, DataRequests } from './application/data-requests.js'
import { HtmlPageReader } from './infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from './infrastructure/data-requests/https-guarded-fetcher.js'
import { operatorStubOf } from './infrastructure/data-requests/operator-stub.js'
import { PrismaBlockedDomains } from './infrastructure/data-requests/prisma-blocked-domains.js'
import { PrismaDataRequestDays } from './infrastructure/data-requests/prisma-data-request-days.js'
import type { RequestsOver } from './infrastructure/outside/remote-transport.js'

/** The token of the guarded request over the steps of a fetching server (28.4), among the providers. */
export const REQUESTS_OVER = Symbol('RequestsOver')

/**
 * The guarded request of the users' data requests and of the service's own reads, with its guards, its block list and its ledger: the API's and the
 * runner's. Nothing but the door's built-in transport reads from it directly (28.3); everything else asks the door.
 */
@Module({
  providers: [
    {
      provide: DATA_REQUESTS,
      useFactory: (
        database: Database,
        clock: Clock,
        log: Logger,
        notifier: Notifier,
        tavilyApiUrl: string | undefined
      ) =>
        new DataRequests(
          new HttpsGuardedFetcher(),
          new PrismaBlockedDomains(database),
          new HtmlPageReader(),
          log,
          new DataRequestLedger(new PrismaDataRequestDays(database), notifier, clock, log),
          operatorStubOf(tavilyApiUrl)
        ),
      inject: [DATABASE, CLOCK, LOGGER, NOTIFIER, { token: TAVILY_API_URL, optional: true }]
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
    }
  ],
  exports: [DATA_REQUESTS, REQUESTS_OVER]
})
export class DataRequestsModule {}
