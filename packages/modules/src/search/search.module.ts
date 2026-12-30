import { Module } from '@nestjs/common'
import type { Logger, Notifier, OutsideCounts, SecretCipher } from '@quaerentor/kernel'
import { BOTS, type Bots, BotsRunnerModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { DATABASE, LOGGER, NOTIFIER, REDIS_URL, SECRET_CIPHER, TAVILY_API_URL } from '../nest/index.js'
import { RUNS, type Runs, RunsRunnerModule, TOPIC_GATE, type TopicGate } from '../runs/index.js'
import { RUN_KEYS, type RunKeys, RunKeysModule } from '../service-keys/index.js'
import { OUTLETS_OF_BOTS, type OutletsOfBots } from './application/active-outlets.js'
import { BOT_SOURCES, BotSources } from './application/bot-sources.js'
import { DATA_REQUESTS, DataRequests } from './application/data-requests.js'
import { OUTSIDE_COUNTS } from './application/outside-counts.js'
import { OUTSIDE_DOOR, type OutsideDoor } from './application/outside-door.js'
import { DataRequestTestsModule, REQUESTS_OVER } from './data-request-tests.module.js'
import type { RequestsOver } from './infrastructure/outside/remote-transport.js'
import { SEARCH_STAGE, SearchStage } from './application/search-stage.js'
import { HttpSearchers } from './infrastructure/http-searchers.js'
import { createOutsideDoor } from './infrastructure/outside/create-outside-door.js'
import { GuardedFeedReader } from './infrastructure/rss/guarded-feed-reader.js'
import { SearchStageConsumer } from './interfaces/search-stage.consumer.js'

/** The door and its counts are made together: one place builds both. */
const OUTSIDE_PARTS = Symbol('OutsideParts')

/**
 * The runner's part of the search that other modules take (record 0002): a bot's sources for a run, and the users' data requests under
 * their guards with the daily limit of their tests (11.10).
 */
@Module({
  imports: [RunKeysModule, DataRequestTestsModule],
  providers: [
    {
      // The one door of the reads from outside (record 0015): its turns and its counts are on the queue's Redis where the process has one, and the fetching
      // servers (28.4) are asked where it holds the key pair of the secrets, which opens theirs: the runner's, not the API's
      provide: OUTSIDE_PARTS,
      useFactory: (
        requests: DataRequests,
        requestsOver: RequestsOver,
        database: Database,
        log: Logger,
        redisUrl: string | undefined,
        cipher: SecretCipher | undefined
      ) =>
        createOutsideDoor({
          requests,
          database,
          log,
          redisUrl,
          ...(cipher !== undefined && { requestsOver, cipher })
        }),
      inject: [
        DATA_REQUESTS,
        REQUESTS_OVER,
        DATABASE,
        LOGGER,
        { token: REDIS_URL, optional: true },
        { token: SECRET_CIPHER, optional: true }
      ]
    },
    { provide: OUTSIDE_DOOR, useFactory: ({ door }: { door: OutsideDoor }) => door, inject: [OUTSIDE_PARTS] },
    {
      provide: OUTSIDE_COUNTS,
      useFactory: ({ counts }: { counts: OutsideCounts }) => counts,
      inject: [OUTSIDE_PARTS]
    },
    {
      provide: BOT_SOURCES,
      useFactory: (
        keys: RunKeys,
        tavilyApiUrl: string,
        requests: DataRequests,
        door: OutsideDoor,
        outlets: OutletsOfBots,
        log: Logger
      ) =>
        new BotSources(keys, new HttpSearchers(tavilyApiUrl, new GuardedFeedReader(requests), door, log), outlets, log),
      inject: [RUN_KEYS, TAVILY_API_URL, DATA_REQUESTS, OUTSIDE_DOOR, OUTLETS_OF_BOTS, LOGGER]
    }
  ],
  exports: [BOT_SOURCES, OUTSIDE_DOOR, OUTSIDE_COUNTS, DataRequestTestsModule]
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
