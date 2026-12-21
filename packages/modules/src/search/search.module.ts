import { Module } from '@nestjs/common'
import type { Logger, Notifier } from '@quaerentor/kernel'
import { USER_KEYS, type UserKeys, UserKeysModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsRunnerModule } from '../bots/index.js'
import { LOGGER, TAVILY_API_URL, NOTIFIER } from '../nest/index.js'
import { RUNS, type Runs, RunsRunnerModule } from '../runs/index.js'
import { OUTLETS_OF_BOTS, type OutletsOfBots } from './application/active-outlets.js'
import { BOT_SOURCES, BotSources } from './application/bot-sources.js'
import { DATA_REQUESTS, DataRequests } from './application/data-requests.js'
import { DataRequestTestsModule } from './data-request-tests.module.js'
import { SEARCH_STAGE, SearchStage } from './application/search-stage.js'
import { HttpSearchers } from './infrastructure/http-searchers.js'
import { GuardedFeedReader } from './infrastructure/rss/guarded-feed-reader.js'
import { SearchStageConsumer } from './interfaces/search-stage.consumer.js'

/**
 * The runner's part of the search that other modules take (record 0002): a bot's sources for a run, and the users' data requests under
 * their guards with the daily limit of their tests (11.10).
 */
@Module({
  imports: [UserKeysModule, DataRequestTestsModule],
  providers: [
    {
      provide: BOT_SOURCES,
      useFactory: (keys: UserKeys, tavilyApiUrl: string, requests: DataRequests, outlets: OutletsOfBots, log: Logger) =>
        new BotSources(keys, new HttpSearchers(tavilyApiUrl, new GuardedFeedReader(requests), log), outlets, log),
      inject: [USER_KEYS, TAVILY_API_URL, DATA_REQUESTS, OUTLETS_OF_BOTS, LOGGER]
    }
  ],
  exports: [BOT_SOURCES, DataRequestTestsModule]
})
export class SearchSourcesModule {}

/** The runner's search stage (record 0002): the consumer of its group's `search` queue. */
@Module({
  imports: [RunsRunnerModule, BotsRunnerModule, SearchSourcesModule],
  providers: [
    {
      provide: SEARCH_STAGE,
      useFactory: (runs: Runs, bots: Bots, sources: BotSources, notifier: Notifier) =>
        new SearchStage(runs, bots, sources, notifier),
      inject: [RUNS, BOTS, BOT_SOURCES, NOTIFIER]
    },
    SearchStageConsumer
  ]
})
export class SearchModule {}
