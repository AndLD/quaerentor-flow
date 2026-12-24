import { Module } from '@nestjs/common'
import type { Clock, Notifier } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import { BOT_IMAGES, type BotImages, BotImagesModule } from '../bot-images/index.js'
import type { Database } from '../database/index.js'
import { LibraryModule, PUBLIC_SOURCES, type PublicSources } from '../library/index.js'
import { CLOCK, DATABASE, NOTIFIER } from '../nest/index.js'
import { BOTS_LIBRARY, BotsLibrary } from './application/bots-library.js'
import { LIBRARY_ADMIN, LibraryAdmin } from './application/library-admin.js'
import { LIBRARY_COUNTS } from './application/library-counts.js'
import { LIBRARY_LIKES, LibraryLikes } from './application/library-likes.js'
import { LIBRARY_LIST, LibraryList } from './application/library-list.js'
import { LIBRARY_RUNS } from './application/library-runs.js'
import { PrismaBotsLibraryStore } from './infrastructure/prisma-bots-library-store.js'
import { PrismaLikesStore } from './infrastructure/prisma-likes-store.js'
import { PrismaLibraryAdminStore } from './infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryListStore } from './infrastructure/prisma-library-list-store.js'
import { PrismaLibraryCounts } from './infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from './infrastructure/prisma-library-runs.js'
import {
  BotLikesController,
  BotProfileController,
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
  imports: [AccountsModule, BotImagesModule, LibraryModule],
  controllers: [
    BotLikesController,
    BotProfileController,
    PublicBotsController,
    PublicLibraryController,
    TagSuggestionsController,
    LibraryAdminController
  ],
  providers: [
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
      provide: BOTS_LIBRARY,
      useFactory: (
        database: Database,
        counts: PrismaLibraryCounts,
        sources: PublicSources,
        clock: Clock,
        images: BotImages,
        runs: PrismaLibraryRuns
      ) => new BotsLibrary(new PrismaBotsLibraryStore(database), counts, sources, clock, images, runs),
      inject: [DATABASE, LIBRARY_COUNTS, PUBLIC_SOURCES, CLOCK, BOT_IMAGES, LIBRARY_RUNS]
    },
    {
      provide: LIBRARY_LIKES,
      useFactory: (database: Database, counts: PrismaLibraryCounts, clock: Clock) =>
        new LibraryLikes(new PrismaLikesStore(database), counts, clock),
      inject: [DATABASE, LIBRARY_COUNTS, CLOCK]
    },
    {
      provide: LIBRARY_ADMIN,
      useFactory: (database: Database, counts: PrismaLibraryCounts, notifier: Notifier, clock: Clock) =>
        new LibraryAdmin(new PrismaLibraryAdminStore(database), counts, notifier, clock),
      inject: [DATABASE, LIBRARY_COUNTS, NOTIFIER, CLOCK]
    },
    {
      provide: LIBRARY_LIST,
      useFactory: (database: Database, counts: PrismaLibraryCounts) =>
        new LibraryList(new PrismaLibraryListStore(database), counts),
      inject: [DATABASE, LIBRARY_COUNTS]
    }
  ],
  exports: [BOTS_LIBRARY, LIBRARY_ADMIN, LIBRARY_COUNTS, LIBRARY_LIKES, LIBRARY_LIST, LIBRARY_RUNS]
})
export class BotsLibraryModule {}
