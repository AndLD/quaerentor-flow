import { Global, Module } from '@nestjs/common'
import type { Clock, JobQueue, Logger, Notifier, ReaderFeed } from '@quaerentor/kernel'
import { AccountsModule, IDENTITY, type Identity, PrismaServiceKeySwitch } from '../accounts/index.js'
import { BOT_DRAFTS, BOTS, type BotDrafts, type Bots, BotsModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import {
  CLOCK,
  DATABASE,
  GEMINI_SETTINGS,
  JOB_QUEUE,
  LOGGER,
  NOTIFIER,
  RUN_SETTINGS,
  SERVICE_BOT_SETTINGS,
  type ServiceBotSettings
} from '../nest/index.js'
import { TelegramPublisher, sleepFor } from '../publishing/index.js'
import {
  RUNS,
  type RunSettings,
  type Runs,
  RunsModule,
  RunsRunnerModule,
  testLimitsOf,
  TOPIC_GATE,
  withStoredTestLimits
} from '../runs/index.js'
import { READER_FEED, readerFeedProvider } from '../readers/index.js'
import { createChatRepository } from '../service-bot/index.js'
import { createServiceKeyRoom, RUN_KEYS, type RunKeys, RunKeysModule } from '../service-keys/index.js'
import { GeminiModels, type GeminiSettings, WRITINGS, type Writings, WritingPostsModule } from '../writing/index.js'
import { SEND_TEST_POST, SendTestPost } from './application/send-test-post.js'
import { TELL_WAITING, TellWaiting } from './application/tell-waiting.js'
import { TopicJudge } from './application/topic-judge.js'
import { TEST_MODE, TestMode } from './application/test-mode.js'
import { TEST_POSTS, TestPosts } from './application/test-posts.js'
import { PrismaDigestAvailability } from './infrastructure/prisma-digest-availability.js'
import { PrismaTestModeRepository } from './infrastructure/prisma-test-mode-repository.js'
import { PrismaTopicJudgements } from './infrastructure/prisma-topic-judgements.js'
import { TestModeController } from './interfaces/test-mode.controller.js'
import { TestPostsConsumer } from './interfaces/test-posts.consumer.js'
import { TestWaitsConsumer } from './interfaces/test-waits.consumer.js'

/** The API's part of the test mode (record 0013): who may run a test, and the start of one. */
@Module({
  imports: [AccountsModule, BotsModule, RunsModule],
  controllers: [TestModeController],
  providers: [
    {
      provide: TEST_MODE,
      useFactory: (database: Database, runs: Runs, bots: Bots, drafts: BotDrafts, identity: Identity, clock: Clock) =>
        new TestMode(
          new PrismaTestModeRepository(database),
          runs,
          createServiceKeyRoom(database, clock),
          bots,
          drafts,
          new PrismaTopicJudgements(database),
          identity.hashAddress,
          clock,
          new PrismaServiceKeySwitch(database)
        ),
      inject: [DATABASE, RUNS, BOTS, BOT_DRAFTS, IDENTITY, CLOCK]
    },
    {
      provide: TEST_POSTS,
      useFactory: (database: Database, runs: Runs) =>
        new TestPosts(new PrismaTestModeRepository(database), runs, createChatRepository(database)),
      inject: [DATABASE, RUNS]
    }
  ],
  exports: [TEST_MODE]
})
export class TestModeModule {}

/** The runner's part: the test post sent to the private chat, where the runner has the service's bot's token. */
@Module({
  imports: [RunsRunnerModule, WritingPostsModule],
  providers: [
    {
      provide: SEND_TEST_POST,
      useFactory: (
        database: Database,
        runs: Runs,
        writings: Writings,
        settings: ServiceBotSettings,
        clock: Clock,
        log: Logger
      ) =>
        new SendTestPost(
          new PrismaTestModeRepository(database),
          runs,
          writings,
          createChatRepository(database),
          new TelegramPublisher(settings.apiUrl),
          settings.token,
          clock,
          log,
          sleepFor
        ),
      inject: [DATABASE, RUNS, WRITINGS, SERVICE_BOT_SETTINGS, CLOCK, LOGGER]
    },
    TestPostsConsumer,
    {
      provide: TELL_WAITING,
      useFactory: (database: Database, runs: Runs, notifier: Notifier, queue: JobQueue, clock: Clock) =>
        new TellWaiting(
          new PrismaTestModeRepository(database),
          runs,
          createServiceKeyRoom(database, clock),
          notifier,
          queue,
          clock
        ),
      inject: [DATABASE, RUNS, NOTIFIER, JOB_QUEUE, CLOCK]
    },
    TestWaitsConsumer
  ]
})
export class TestModeRunnerModule {}

/**
 * The judgement of a test run's topics (record 0013), which the search and the writing stages of the runner ask: given to every module of the
 * runner, as they are under this one and cannot import it.
 */
@Global()
@Module({
  imports: [RunKeysModule],
  providers: [
    {
      provide: TOPIC_GATE,
      useFactory: (
        database: Database,
        keys: RunKeys,
        settings: GeminiSettings,
        runSettings: RunSettings,
        clock: Clock,
        log: Logger,
        readers: ReaderFeed
      ) =>
        new TopicJudge(
          new PrismaTopicJudgements(database),
          keys,
          new GeminiModels(settings, log, clock),
          async () => (await testLimitsOf(withStoredTestLimits(database, runSettings))).judgementsPerUserADay,
          clock,
          new PrismaTestModeRepository(database),
          new PrismaDigestAvailability(database),
          readers
        ),
      inject: [DATABASE, RUN_KEYS, GEMINI_SETTINGS, RUN_SETTINGS, CLOCK, LOGGER, READER_FEED]
    },
    readerFeedProvider
  ],
  exports: [TOPIC_GATE]
})
export class TopicGateModule {}
