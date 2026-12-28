import { Module } from '@nestjs/common'
import type { Clock, JobQueue, Logger, Notifier, ReaderFeed } from '@quaerentor/kernel'
import { AccountsModule, SignUpPruningModule } from '../accounts/index.js'
import { BotInvitationsRunnerModule } from '../bot-invitations/index.js'
import { SNAPSHOT_FOLLOWER, type SnapshotFollower } from '../bot-versions/index.js'
import { ReadersRunnerModule } from '../readers/index.js'
import { SiteRunnerModule } from '../site/index.js'
import { BOT_SECRETS, BOTS, type BotSecrets, type Bots, BotsModule, BotsRunnerModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import {
  CLOCK,
  DATABASE,
  JOB_QUEUE,
  LOGGER,
  NOTIFIER,
  SERVICE_BOT_SETTINGS,
  type ServiceBotSettings,
  TELEGRAM_API_URL,
  TELEGRAM_TIMEOUT_MS
} from '../nest/index.js'
import { READER_FEED, readerFeedProvider } from '../readers/index.js'
import { RUNS, type Runs, RunsModule, RunsRunnerModule, TOPIC_GATE, type TopicGate } from '../runs/index.js'
import {
  POST_REWRITER,
  type PostRewriter,
  WRITINGS,
  type Writings,
  WritingModule,
  WritingPostsModule
} from '../writing/index.js'
import { POST_PREVIEWS, PostPreviews } from './application/post-previews.js'
import { POST_REVIEWS, PostReviews } from './application/post-reviews.js'
import { PUBLICATIONS, Publications } from './application/publications.js'
import { PacedPublisher, sleepFor } from './application/paced-publisher.js'
import { POST_STATISTICS, PostStatistics } from './application/post-statistics.js'
import { PUBLISHING_STAGE, PublishingStage } from './application/publishing-stage.js'
import { RUN_ERASER, type RunEraser } from './application/run-eraser.js'
import { RUN_REPORTS, RunReports } from './application/run-reports.js'
import { digestOutletOf } from './infrastructure/digest-outlet.js'
import { PrismaDeliveryRepository } from './infrastructure/prisma-delivery-repository.js'
import { PrismaReaderDeliveryRepository } from './infrastructure/prisma-reader-delivery-repository.js'
import { PrismaRunEraser } from './infrastructure/prisma-run-eraser.js'
import { PrismaStatisticsStore } from './infrastructure/prisma-statistics-store.js'
import { TelegramPublisher } from './infrastructure/telegram-publisher.js'
import { BotStatisticsController } from './interfaces/bot-statistics.controller.js'
import { PostPreviewsController } from './interfaces/post-previews.controller.js'
import { PostReviewsController } from './interfaces/post-reviews.controller.js'
import { PublicationsController } from './interfaces/publications.controller.js'
import { PublishingStageConsumer } from './interfaces/publishing-stage.consumer.js'
import { RunReportsController } from './interfaces/run-reports.controller.js'

/** The API's part of the publishing: a run's report, a user's resend and take-down, and the schedule of the retention. */
@Module({
  imports: [AccountsModule, RunsModule, BotsModule, WritingPostsModule],
  controllers: [
    RunReportsController,
    PublicationsController,
    PostPreviewsController,
    PostReviewsController,
    BotStatisticsController
  ],
  providers: [
    readerFeedProvider,
    { provide: POST_PREVIEWS, useFactory: (clock: Clock) => new PostPreviews(clock), inject: [CLOCK] },
    {
      provide: PUBLICATIONS,
      useFactory: (runs: Runs, queue: JobQueue, clock: Clock) => new Publications(runs, queue, clock),
      inject: [RUNS, JOB_QUEUE, CLOCK]
    },
    {
      provide: POST_REVIEWS,
      useFactory: (runs: Runs, bots: Bots, writings: Writings, clock: Clock, readers: ReaderFeed) =>
        new PostReviews(runs, bots, writings, clock, readers),
      inject: [RUNS, BOTS, WRITINGS, CLOCK, READER_FEED]
    },
    {
      provide: RUN_REPORTS,
      useFactory: (runs: Runs, bots: Bots, writings: Writings, database: Database) =>
        new RunReports(
          runs,
          bots,
          writings,
          new PrismaDeliveryRepository(database),
          new PrismaReaderDeliveryRepository(database)
        ),
      inject: [RUNS, BOTS, WRITINGS, DATABASE]
    },
    {
      provide: RUN_ERASER,
      useFactory: (database: Database): RunEraser => new PrismaRunEraser(database),
      inject: [DATABASE]
    },
    {
      provide: POST_STATISTICS,
      useFactory: (database: Database, clock: Clock) => new PostStatistics(new PrismaStatisticsStore(database), clock),
      inject: [DATABASE, CLOCK]
    }
  ],
  exports: [PUBLICATIONS, RUN_REPORTS, RUN_ERASER, POST_STATISTICS]
})
export class PublishingModule {}

/** The runner's publishing stage (record 0002): the consumer of its group's `publishing` queue and of the maintenance. */
@Module({
  imports: [
    RunsRunnerModule,
    BotsRunnerModule,
    WritingModule,
    SignUpPruningModule,
    BotInvitationsRunnerModule,
    ReadersRunnerModule,
    SiteRunnerModule
  ],
  providers: [
    {
      provide: PUBLISHING_STAGE,
      useFactory: (
        runs: Runs,
        bots: Bots,
        secrets: BotSecrets,
        writings: Writings,
        database: Database,
        telegram: string,
        queue: JobQueue,
        clock: Clock,
        log: Logger,
        notifier: Notifier,
        rewriter: PostRewriter,
        serviceBot: ServiceBotSettings,
        topics: TopicGate,
        follower: SnapshotFollower,
        readers: ReaderFeed,
        telegramTimeoutMs?: number
      ) =>
        new PublishingStage(
          runs,
          bots,
          secrets,
          writings,
          new PrismaDeliveryRepository(database),
          new PacedPublisher(new TelegramPublisher(telegram, telegramTimeoutMs), clock, sleepFor),
          queue,
          clock,
          log,
          new PrismaRunEraser(database),
          notifier,
          rewriter,
          digestOutletOf(database, serviceBot.token, topics),
          follower,
          new PrismaReaderDeliveryRepository(database),
          readers
        ),
      inject: [
        RUNS,
        BOTS,
        BOT_SECRETS,
        WRITINGS,
        DATABASE,
        TELEGRAM_API_URL,
        JOB_QUEUE,
        CLOCK,
        LOGGER,
        NOTIFIER,
        POST_REWRITER,
        SERVICE_BOT_SETTINGS,
        TOPIC_GATE,
        SNAPSHOT_FOLLOWER,
        READER_FEED,
        { token: TELEGRAM_TIMEOUT_MS, optional: true }
      ]
    },
    readerFeedProvider,
    PublishingStageConsumer
  ]
})
export class PublishingRunnerModule {}
