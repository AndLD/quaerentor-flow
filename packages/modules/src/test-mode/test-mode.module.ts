import { Module } from '@nestjs/common'
import type { Clock, JobQueue, Logger, Notifier } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import {
  CLOCK,
  DATABASE,
  JOB_QUEUE,
  LOGGER,
  NOTIFIER,
  SERVICE_BOT_SETTINGS,
  type ServiceBotSettings
} from '../nest/index.js'
import { TelegramPublisher } from '../publishing/index.js'
import { RUNS, type Runs, RunsModule, RunsRunnerModule } from '../runs/index.js'
import { createChatRepository } from '../service-bot/index.js'
import { createServiceKeyRoom } from '../service-keys/index.js'
import { WRITINGS, type Writings, WritingPostsModule } from '../writing/index.js'
import { SEND_TEST_POST, SendTestPost, sleepFor } from './application/send-test-post.js'
import { TELL_WAITING, TellWaiting } from './application/tell-waiting.js'
import { TEST_MODE, TestMode } from './application/test-mode.js'
import { TEST_POSTS, TestPosts } from './application/test-posts.js'
import { PrismaTestModeRepository } from './infrastructure/prisma-test-mode-repository.js'
import { TestModeController } from './interfaces/test-mode.controller.js'
import { TestPostsConsumer } from './interfaces/test-posts.consumer.js'
import { TestWaitsConsumer } from './interfaces/test-waits.consumer.js'

/** The API's part of the test mode (record 0013): who may run a test, and the start of one. */
@Module({
  imports: [AccountsModule, RunsModule],
  controllers: [TestModeController],
  providers: [
    {
      provide: TEST_MODE,
      useFactory: (database: Database, runs: Runs, clock: Clock) =>
        new TestMode(new PrismaTestModeRepository(database), runs, createServiceKeyRoom(database, clock), clock),
      inject: [DATABASE, RUNS, CLOCK]
    },
    {
      provide: TEST_POSTS,
      useFactory: (database: Database, runs: Runs) =>
        new TestPosts(new PrismaTestModeRepository(database), runs, createChatRepository(database)),
      inject: [DATABASE, RUNS]
    }
  ]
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
