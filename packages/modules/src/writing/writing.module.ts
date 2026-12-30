import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, Logger, ReaderFeed } from '@quaerentor/kernel'
import { UserKeysModule } from '../accounts/index.js'
import { BOT_SECRETS, type BotSecrets, BOTS, type Bots, BotsRunnerModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, GEMINI_SETTINGS, LOGGER } from '../nest/index.js'
import { READER_FEED, readerFeedProvider } from '../readers/index.js'
import { RUNS, type Runs, RunsRunnerModule, TOPIC_GATE, type TopicGate } from '../runs/index.js'
import { RUN_KEYS, type RunKeys, RunKeysModule } from '../service-keys/index.js'
import {
  BOT_SOURCES,
  type BotSources,
  OUTSIDE_REQUESTS,
  type OutsideRequests,
  SearchSourcesModule
} from '../search/index.js'
import { POST_REWRITER, RewritePosts } from './application/rewrite-posts.js'
import { WRITING_STAGE, WritingStage } from './application/writing-stage.js'
import { WRITINGS, Writings } from './application/writings.js'
import { GeminiModels, type GeminiSettings } from './infrastructure/gemini-models.js'
import { PrismaFixedItemRecords } from './infrastructure/prisma-fixed-item-records.js'
import { PrismaItemStore } from './infrastructure/prisma-item-store.js'
import { PrismaWrittenPostRepository } from './infrastructure/prisma-written-post-repository.js'
import { WritingStageConsumer } from './interfaces/writing-stage.consumer.js'

/** The posts that the runs wrote, which the publishing sends and the API shows. */
@Module({
  providers: [
    {
      provide: WRITINGS,
      useFactory: (database: Database, clock: Clock) =>
        new Writings(new PrismaWrittenPostRepository(database), new PrismaFixedItemRecords(database, clock)),
      inject: [DATABASE, CLOCK]
    }
  ],
  exports: [WRITINGS]
})
export class WritingPostsModule {}

/** The runner's writing stage (record 0002): the consumer of its group's `writing` queue, and the posts it wrote for the publishing. */
@Module({
  imports: [RunsRunnerModule, BotsRunnerModule, UserKeysModule, RunKeysModule, SearchSourcesModule, WritingPostsModule],
  providers: [
    {
      provide: WRITING_STAGE,
      useFactory: (
        runs: Runs,
        bots: Bots,
        keys: RunKeys,
        database: Database,
        settings: GeminiSettings,
        clock: Clock,
        log: Logger,
        requests: OutsideRequests,
        secrets: BotSecrets,
        sources: BotSources,
        topics: TopicGate,
        readers: ReaderFeed
      ) =>
        new WritingStage(
          runs,
          bots,
          keys,
          new GeminiModels(settings, log, clock),
          new PrismaItemStore(database, clock),
          new PrismaWrittenPostRepository(database),
          { requests, secrets, searchOf: sources.searchOf.bind(sources) },
          new PrismaFixedItemRecords(database, clock),
          clock,
          randomUUID,
          log,
          topics,
          readers
        ),
      inject: [
        RUNS,
        BOTS,
        RUN_KEYS,
        DATABASE,
        GEMINI_SETTINGS,
        CLOCK,
        LOGGER,
        OUTSIDE_REQUESTS,
        BOT_SECRETS,
        BOT_SOURCES,
        TOPIC_GATE,
        READER_FEED
      ]
    },
    {
      provide: POST_REWRITER,
      useFactory: (
        bots: Bots,
        keys: RunKeys,
        database: Database,
        settings: GeminiSettings,
        clock: Clock,
        log: Logger,
        requests: OutsideRequests,
        secrets: BotSecrets,
        sources: BotSources,
        readers: ReaderFeed
      ) =>
        new RewritePosts(
          bots,
          keys,
          new GeminiModels(settings, log, clock),
          new PrismaItemStore(database, clock),
          new PrismaWrittenPostRepository(database),
          { requests, secrets, searchOf: sources.searchOf.bind(sources) },
          new PrismaFixedItemRecords(database, clock),
          clock,
          log,
          readers
        ),
      inject: [
        BOTS,
        RUN_KEYS,
        DATABASE,
        GEMINI_SETTINGS,
        CLOCK,
        LOGGER,
        OUTSIDE_REQUESTS,
        BOT_SECRETS,
        BOT_SOURCES,
        READER_FEED
      ]
    },
    readerFeedProvider,
    WritingStageConsumer
  ],
  exports: [WritingPostsModule, POST_REWRITER]
})
export class WritingModule {}
