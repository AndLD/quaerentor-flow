import { Module } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { Clock, Logger, Notifier } from '@quaerentor/kernel'
import { AccessModule } from '../access/index.js'
import { AccountsModule } from '../accounts/index.js'
import { BOT_IMAGES, type BotImages, BotImagesModule } from '../bot-images/index.js'
import type { Database } from '../database/index.js'
import { BOTS, type Bots, BotsModule } from '../bots/index.js'
import {
  COPIED_SOURCES,
  type CopiedSources,
  LibraryModule,
  PUBLIC_SOURCES,
  type PublicSources
} from '../library/index.js'
import { PlansModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { CLOCK, DATABASE, LOGGER, NOTIFIER } from '../nest/index.js'
import { USER_TAG_READER, type UserTagReader, UserTagsModule } from '../user-tags/index.js'
import { BOT_COPIER, BotCopier } from './application/bot-copier.js'
import { CHANNEL_JOIN, ChannelJoin } from './application/channel-join.js'
import { BOTS_LIBRARY, BotsLibrary } from './application/bots-library.js'
import { LANDING_LISTS, LandingLists } from './application/landing-lists.js'
import { LIBRARY_ADMIN, LibraryAdmin } from './application/library-admin.js'
import { LIBRARY_COUNTS } from './application/library-counts.js'
import { LIBRARY_LIKES, LibraryLikes } from './application/library-likes.js'
import { LIBRARY_LIST, LibraryList } from './application/library-list.js'
import { LIBRARY_RUNS } from './application/library-runs.js'
import { PICTURE_READERS, PictureReaders } from './application/picture-readers.js'
import { REVIEW_RULES, ReviewRules } from './application/review-rules.js'
import { PrismaLandingListsStore } from './infrastructure/prisma-landing-lists-store.js'
import { PrismaReviewSettingsStore } from './infrastructure/prisma-review-settings-store.js'
import { PrismaChannelPresses } from './infrastructure/prisma-channel-presses.js'
import { PrismaCopyStore } from './infrastructure/prisma-copy-store.js'
import { PrismaBotsLibraryStore } from './infrastructure/prisma-bots-library-store.js'
import { PrismaLikesStore } from './infrastructure/prisma-likes-store.js'
import { PrismaLibraryAdminStore } from './infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryListStore } from './infrastructure/prisma-library-list-store.js'
import { PrismaLibraryCounts } from './infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from './infrastructure/prisma-library-runs.js'
import { PrismaPictureStore } from './infrastructure/prisma-picture-store.js'
import { BotImageFilesController } from './interfaces/bot-image-files.controller.js'
import {
  BotLikesController,
  BotProfileController,
  CopyBotController,
  PublicBotsController,
  PublicLibraryController,
  TagSuggestionsController
} from './interfaces/bots-library.controller.js'
import { LibraryAdminController } from './interfaces/library-admin.controller.js'

/**
 * The bots library (record 0002, task 25.1): a bot's public profile, the one rule of when a bot is public, what the public sees of it and the
 * counts of its likes and copies. The pages that list, like and copy the bots, and the admin's (task 25.7), are built on it (phase 25).
 */
@Module({
  imports: [AccessModule, AccountsModule, BotImagesModule, BotsModule, LibraryModule, PlansModule, UserTagsModule],
  controllers: [
    BotImageFilesController,
    BotLikesController,
    BotProfileController,
    CopyBotController,
    PublicBotsController,
    PublicLibraryController,
    TagSuggestionsController,
    LibraryAdminController
  ],
  providers: [
    {
      provide: PICTURE_READERS,
      useFactory: (database: Database) => new PictureReaders(new PrismaPictureStore(database)),
      inject: [DATABASE]
    },
    {
      provide: LIBRARY_COUNTS,
      useFactory: (database: Database) => new PrismaLibraryCounts(database),
      inject: [DATABASE]
    },
    {
      provide: LIBRARY_RUNS,
      useFactory: (database: Database) => new PrismaLibraryRuns(database),
      inject: [DATABASE]
    },
    {
      provide: REVIEW_RULES,
      useFactory: (database: Database, tags: UserTagReader, limits: UserLimits, clock: Clock) =>
        new ReviewRules(new PrismaReviewSettingsStore(database), tags, limits, clock, randomUUID),
      inject: [DATABASE, USER_TAG_READER, USER_LIMITS, CLOCK]
    },
    {
      provide: BOTS_LIBRARY,
      useFactory: (
        database: Database,
        counts: PrismaLibraryCounts,
        sources: PublicSources,
        clock: Clock,
        images: BotImages,
        runs: PrismaLibraryRuns,
        review: ReviewRules,
        notifier: Notifier
      ) =>
        new BotsLibrary(new PrismaBotsLibraryStore(database), counts, sources, clock, images, runs, review, notifier),
      inject: [DATABASE, LIBRARY_COUNTS, PUBLIC_SOURCES, CLOCK, BOT_IMAGES, LIBRARY_RUNS, REVIEW_RULES, NOTIFIER]
    },
    {
      provide: CHANNEL_JOIN,
      useFactory: (library: BotsLibrary, database: Database, clock: Clock, log: Logger) =>
        new ChannelJoin(library, new PrismaChannelPresses(database), clock, log),
      inject: [BOTS_LIBRARY, DATABASE, CLOCK, LOGGER]
    },
    {
      provide: LIBRARY_LIKES,
      useFactory: (database: Database, counts: PrismaLibraryCounts, clock: Clock) =>
        new LibraryLikes(new PrismaLikesStore(database), counts, clock),
      inject: [DATABASE, LIBRARY_COUNTS, CLOCK]
    },
    {
      provide: BOT_COPIER,
      useFactory: (
        library: BotsLibrary,
        bots: Bots,
        limits: UserLimits,
        sources: CopiedSources,
        database: Database,
        clock: Clock
      ) => new BotCopier(library, bots, limits, sources, new PrismaCopyStore(database), clock),
      inject: [BOTS_LIBRARY, BOTS, USER_LIMITS, COPIED_SOURCES, DATABASE, CLOCK]
    },
    {
      provide: LIBRARY_ADMIN,
      useFactory: (
        database: Database,
        counts: PrismaLibraryCounts,
        notifier: Notifier,
        clock: Clock,
        library: BotsLibrary,
        images: BotImages,
        log: Logger
      ) => new LibraryAdmin(new PrismaLibraryAdminStore(database), counts, notifier, clock, library, images, log),
      inject: [DATABASE, LIBRARY_COUNTS, NOTIFIER, CLOCK, BOTS_LIBRARY, BOT_IMAGES, LOGGER]
    },
    {
      provide: LANDING_LISTS,
      useFactory: (database: Database, admin: LibraryAdmin, clock: Clock, log: Logger) =>
        new LandingLists(new PrismaLandingListsStore(database), admin, clock, log),
      inject: [DATABASE, LIBRARY_ADMIN, CLOCK, LOGGER]
    },
    {
      provide: LIBRARY_LIST,
      useFactory: (database: Database, counts: PrismaLibraryCounts) =>
        new LibraryList(new PrismaLibraryListStore(database), counts),
      inject: [DATABASE, LIBRARY_COUNTS]
    }
  ],
  exports: [
    BOT_COPIER,
    BOTS_LIBRARY,
    LANDING_LISTS,
    LIBRARY_ADMIN,
    LIBRARY_COUNTS,
    LIBRARY_LIKES,
    LIBRARY_LIST,
    LIBRARY_RUNS,
    REVIEW_RULES
  ]
})
export class BotsLibraryModule {}
