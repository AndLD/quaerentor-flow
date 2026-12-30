import { Module } from '@nestjs/common'
import type { Logger, Notifier } from '@quaerentor/kernel'
import { BOTS, type Bots, BotsRunnerModule } from '../bots/index.js'
import { LOGGER, NOTIFIER, TAVILY_API_URL } from '../nest/index.js'
import { RUNS, type Runs, RunsRunnerModule, TOPIC_GATE, type TopicGate } from '../runs/index.js'
import { RUN_KEYS, type RunKeys, RunKeysModule } from '../service-keys/index.js'
import { OUTLETS_OF_BOTS, type OutletsOfBots } from './application/active-outlets.js'
import { BOT_SOURCES, BotSources } from './application/bot-sources.js'
import { OUTSIDE_DOOR, type OutsideDoor } from './application/outside-door.js'
import { DataRequestTestsModule } from './data-request-tests.module.js'
import { OutsideDoorModule } from './outside-door.module.js'
import { SEARCH_STAGE, SearchStage } from './application/search-stage.js'
import { HttpSearchers } from './infrastructure/http-searchers.js'
import { SearchStageConsumer } from './interfaces/search-stage.consumer.js'

/**
 * The runner's part of the search that other modules take (record 0002): a bot's sources for a run, and the users' data requests under
 * their guards with the daily limit of their tests (11.10), all read through the one door of the process (28.3).
 */
@Module({
  imports: [RunKeysModule, DataRequestTestsModule, OutsideDoorModule],
  providers: [
    {
      provide: BOT_SOURCES,
      useFactory: (keys: RunKeys, tavilyApiUrl: string, door: OutsideDoor, outlets: OutletsOfBots, log: Logger) =>
        new BotSources(keys, new HttpSearchers(tavilyApiUrl, door, log), outlets, log),
      inject: [RUN_KEYS, TAVILY_API_URL, OUTSIDE_DOOR, OUTLETS_OF_BOTS, LOGGER]
    }
  ],
  exports: [BOT_SOURCES, OutsideDoorModule, DataRequestTestsModule]
})
export class SearchSourcesModule {}

/** The runner's search stage (record 0002): the consumer of its group's `search` queue. */
@Module({
  imports: [RunsRunnerModule, BotsRunnerModule, SearchSourcesModule],
  providers: [
    {
      provide: SEARCH_STAGE,
      useFactory: (runs: Runs, bots: Bots, sources: BotSources, notifier: Notifier, topics: TopicGate) =>
        new SearchStage(runs, bots, sources, notifier, topics),
      inject: [RUNS, BOTS, BOT_SOURCES, NOTIFIER, TOPIC_GATE]
    },
    SearchStageConsumer
  ]
})
export class SearchModule {}
