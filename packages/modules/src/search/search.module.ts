import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, Logger } from '@quaerentor/kernel'
import { USER_KEYS, type UserKeys, UserKeysModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsRunnerModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER, TAVILY_API_URL } from '../nest/index.js'
import { RUNS, type Runs, RunsRunnerModule } from '../runs/index.js'
import { DATA_REQUEST_LIMITS } from './domain/data-request.js'
import { OUTLETS_OF_BOTS, type OutletsOfBots } from './application/active-outlets.js'
import { BOT_SOURCES, BotSources } from './application/bot-sources.js'
import { DATA_REQUEST_TESTS, DataRequestTests } from './application/data-request-tests.js'
import { DATA_REQUESTS, DataRequests } from './application/data-requests.js'
import { SEARCH_STAGE, SearchStage } from './application/search-stage.js'
import { HtmlPageReader } from './infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from './infrastructure/data-requests/https-guarded-fetcher.js'
import { PrismaBlockedDomains } from './infrastructure/data-requests/prisma-blocked-domains.js'
import { PrismaDataRequestTestRepository } from './infrastructure/data-requests/prisma-data-request-test-repository.js'
import { HttpSearchers } from './infrastructure/http-searchers.js'
import { GuardedFeedReader } from './infrastructure/rss/guarded-feed-reader.js'
import { SearchStageConsumer } from './interfaces/search-stage.consumer.js'

/**
 * The runner's part of the search that other modules take (record 0002): a bot's sources for a run, and the users' data requests under
 * their guards with the daily limit of their tests (11.10).
 */
@Module({
  imports: [UserKeysModule],
  providers: [
    {
      provide: BOT_SOURCES,
      useFactory: (keys: UserKeys, tavilyApiUrl: string, requests: DataRequests, outlets: OutletsOfBots, log: Logger) =>
        new BotSources(keys, new HttpSearchers(tavilyApiUrl, new GuardedFeedReader(requests), log), outlets, log),
      inject: [USER_KEYS, TAVILY_API_URL, DATA_REQUESTS, OUTLETS_OF_BOTS, LOGGER]
    },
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
          DATA_REQUEST_LIMITS.testsPerDay,
          clock
        ),
      inject: [DATA_REQUESTS, DATABASE, CLOCK]
    }
  ],
  exports: [BOT_SOURCES, DATA_REQUESTS, DATA_REQUEST_TESTS]
})
export class SearchSourcesModule {}

/** The runner's search stage (record 0002): the consumer of its group's `search` queue. */
@Module({
  imports: [RunsRunnerModule, BotsRunnerModule, SearchSourcesModule],
  providers: [
    {
      provide: SEARCH_STAGE,
      useFactory: (runs: Runs, bots: Bots, sources: BotSources) => new SearchStage(runs, bots, sources),
      inject: [RUNS, BOTS, BOT_SOURCES]
    },
    SearchStageConsumer
  ]
})
export class SearchModule {}
