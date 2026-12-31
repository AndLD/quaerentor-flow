import { randomUUID } from 'node:crypto'
import { Global, Module } from '@nestjs/common'
import type { Clock, JobQueue, Logger, Notifier } from '@quaerentor/kernel'
import { AccountsModule, USER_KEYS, type UserKeys, UserKeysModule } from '../accounts/index.js'
import { BOT_COPIES, BOT_DRAFTS, BOTS, type BotDrafts, type Bots, BotsModule, BotsRunnerModule } from '../bots/index.js'
import { SNAPSHOT_FOLLOWER, type SnapshotFollower } from '../bot-versions/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, GEMINI_SETTINGS, JOB_QUEUE, LOGGER, NOTIFIER } from '../nest/index.js'
import { RUNS, type Runs, RunsRunnerModule } from '../runs/index.js'
import { OUTLETS_OF_BOTS, OUTSIDE_REQUESTS, type OutsideRequests, SearchSourcesModule } from '../search/index.js'
import { GeminiModels, type GeminiSettings } from '../writing/index.js'
import { BOT_LIBRARY, BotLibrary } from './application/bot-library.js'
import { LIBRARY_ADMIN, LibraryAdmin } from './application/library-admin.js'
import { LIBRARY_REVIEW, LibraryReview } from './application/library-review.js'
import { CheckFeeds } from './application/check-feeds.js'
import { FindFeeds } from './application/find-feeds.js'
import { FindOutlets } from './application/find-outlets.js'
import { LIBRARY, Library } from './application/library.js'
import { LibraryCopies } from './application/library-copies.js'
import { LibraryOutlets } from './application/library-outlets.js'
import { COPIED_SOURCES, CopiedSources } from './application/copied-sources.js'
import { PUBLIC_SOURCES, PublicSources } from './application/public-sources.js'
import { ProposeTags } from './application/propose-tags.js'
import { CHECK_FEEDS, FIND_FEEDS, FIND_OUTLETS, OUTLET_SETTINGS, PROPOSE_TAGS } from './application/tokens.js'
import { GuardedFeedProbe } from './infrastructure/guarded-feed-probe.js'
import { HomepageFeedFinder } from './infrastructure/homepage-feed-finder.js'
import { PrismaLibraryAdminStore } from './infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryRepository } from './infrastructure/prisma-library-repository.js'
import { PrismaLibraryReviewStore } from './infrastructure/prisma-library-review-store.js'
import { PrismaOutletRepository } from './infrastructure/prisma-outlet-repository.js'
import { PrismaOutletSettingsStore } from './infrastructure/prisma-outlet-settings-store.js'
import { LibraryConsumer } from './interfaces/library.consumer.js'
import { LibraryAdminController } from './interfaces/library-admin.controller.js'
import { LibraryController } from './interfaces/library.controller.js'
import { LibraryReviewController } from './interfaces/library-review.controller.js'
import { OutletSettingsController, OutletSettingsReadController } from './interfaces/outlet-settings.controller.js'

const libraryProvider = {
  provide: LIBRARY,
  useFactory: (database: Database, queue: JobQueue, clock: Clock) =>
    new Library(new PrismaLibraryRepository(database), queue, clock, randomUUID),
  inject: [DATABASE, JOB_QUEUE, CLOCK]
}

/** The bot's set of entries, as a copy of a bot takes it; global, as the bots declare what they need and the library gives it. */
@Global()
@Module({
  providers: [
    {
      provide: BOT_COPIES,
      useFactory: (database: Database, clock: Clock) => new LibraryCopies(new PrismaLibraryRepository(database), clock),
      inject: [DATABASE, CLOCK]
    }
  ],
  exports: [BOT_COPIES]
})
class LibraryCopiesModule {}

/**
 * The API's part of the library: the facade that adds, reviews and suggests the sources, the schedules of the work on the feeds, and the
 * routes of the cabinet's choice of a bot's sources (task 12.15), the admin area's search: the sources of a bot, the outlets and their feeds
 * (task 13.6), and the review of the library (task 13.13).
 */
@Module({
  imports: [AccountsModule, BotsModule, LibraryCopiesModule],
  controllers: [
    LibraryController,
    LibraryAdminController,
    LibraryReviewController,
    OutletSettingsController,
    OutletSettingsReadController
  ],
  providers: [
    libraryProvider,
    {
      provide: OUTLET_SETTINGS,
      useFactory: (database: Database) => new PrismaOutletSettingsStore(database),
      inject: [DATABASE]
    },
    {
      provide: PUBLIC_SOURCES,
      useFactory: (database: Database) => new PublicSources(new PrismaLibraryRepository(database)),
      inject: [DATABASE]
    },
    {
      provide: COPIED_SOURCES,
      useFactory: (database: Database) => new CopiedSources(new PrismaLibraryRepository(database)),
      inject: [DATABASE]
    },
    {
      provide: LIBRARY_ADMIN,
      useFactory: (bots: Bots, database: Database, queue: JobQueue, clock: Clock, notifier: Notifier) =>
        new LibraryAdmin(
          new PrismaLibraryAdminStore(database),
          new PrismaLibraryRepository(database),
          bots,
          queue,
          clock,
          randomUUID,
          notifier
        ),
      inject: [BOTS, DATABASE, JOB_QUEUE, CLOCK, NOTIFIER]
    },
    {
      provide: LIBRARY_REVIEW,
      useFactory: (database: Database, notifier: Notifier, clock: Clock) =>
        new LibraryReview(new PrismaLibraryReviewStore(database), notifier, clock),
      inject: [DATABASE, NOTIFIER, CLOCK]
    },
    {
      provide: BOT_LIBRARY,
      useFactory: (bots: Bots, drafts: BotDrafts, library: Library, database: Database) =>
        new BotLibrary(bots, drafts, library, new PrismaLibraryRepository(database)),
      inject: [BOTS, BOT_DRAFTS, LIBRARY, DATABASE]
    }
  ],
  exports: [LIBRARY, PUBLIC_SOURCES, COPIED_SOURCES]
})
export class LibraryModule {}

/**
 * The outlets of the bots, as the search asks for them in a run. It is global, as the search module declares what it needs and the library
 * gives it: the library imports the search, never the other way round.
 */
@Global()
@Module({
  providers: [
    {
      provide: OUTLETS_OF_BOTS,
      useFactory: (database: Database) => new LibraryOutlets(new PrismaOutletRepository(database)),
      inject: [DATABASE]
    }
  ],
  exports: [OUTLETS_OF_BOTS]
})
export class LibraryOutletsModule {}

/**
 * The runner's part of the library (record 0002): the check of the feeds, the tags of a new entry, the outlets that the runs find and the
 * search of their feeds (I-43), the consumer of the library's queue.
 */
@Module({
  imports: [UserKeysModule, SearchSourcesModule, LibraryOutletsModule, RunsRunnerModule, BotsRunnerModule],
  providers: [
    libraryProvider,
    {
      provide: PUBLIC_SOURCES,
      useFactory: (database: Database) => new PublicSources(new PrismaLibraryRepository(database)),
      inject: [DATABASE]
    },
    {
      provide: CHECK_FEEDS,
      useFactory: (database: Database, requests: OutsideRequests, clock: Clock, log: Logger, notifier: Notifier) =>
        new CheckFeeds(new PrismaLibraryRepository(database), new GuardedFeedProbe(requests), clock, log, notifier),
      inject: [DATABASE, OUTSIDE_REQUESTS, CLOCK, LOGGER, NOTIFIER]
    },
    {
      provide: PROPOSE_TAGS,
      useFactory: (database: Database, keys: UserKeys, settings: GeminiSettings, clock: Clock, log: Logger) =>
        new ProposeTags(
          new PrismaLibraryRepository(database),
          keys,
          new GeminiModels(settings, log, clock),
          clock,
          log
        ),
      inject: [DATABASE, USER_KEYS, GEMINI_SETTINGS, CLOCK, LOGGER]
    },
    {
      provide: FIND_FEEDS,
      useFactory: (database: Database, requests: OutsideRequests, clock: Clock, log: Logger) =>
        new FindFeeds(
          new PrismaOutletRepository(database),
          new PrismaLibraryRepository(database),
          new HomepageFeedFinder(requests),
          clock,
          randomUUID,
          log,
          new PrismaOutletSettingsStore(database)
        ),
      inject: [DATABASE, OUTSIDE_REQUESTS, CLOCK, LOGGER]
    },
    {
      provide: FIND_OUTLETS,
      useFactory: (
        runs: Runs,
        bots: Bots,
        library: Library,
        database: Database,
        feeds: FindFeeds,
        log: Logger,
        follower: SnapshotFollower
      ) =>
        new FindOutlets(
          runs,
          bots,
          library,
          new PrismaOutletRepository(database),
          feeds,
          follower,
          log,
          new PrismaOutletSettingsStore(database)
        ),
      inject: [RUNS, BOTS, LIBRARY, DATABASE, FIND_FEEDS, SNAPSHOT_FOLLOWER, LOGGER]
    },
    LibraryConsumer
  ],
  exports: [PUBLIC_SOURCES]
})
export class LibraryRunnerModule {}
