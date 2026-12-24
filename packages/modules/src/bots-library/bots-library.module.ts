import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import { BOT_IMAGES, type BotImages, BotImagesModule } from '../bot-images/index.js'
import type { Database } from '../database/index.js'
import { LibraryModule, PUBLIC_SOURCES, type PublicSources } from '../library/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { BOTS_LIBRARY, BotsLibrary } from './application/bots-library.js'
import { LIBRARY_COUNTS } from './application/library-counts.js'
import { LIBRARY_LIST, LibraryList } from './application/library-list.js'
import { PrismaBotsLibraryStore } from './infrastructure/prisma-bots-library-store.js'
import { PrismaLibraryListStore } from './infrastructure/prisma-library-list-store.js'
import { PrismaLibraryCounts } from './infrastructure/prisma-library-counts.js'
import {
  BotProfileController,
  PublicBotsController,
  PublicLibraryController,
  TagSuggestionsController
} from './interfaces/bots-library.controller.js'

/**
 * The bots library (record 0002, task 25.1): a bot's public profile, the one rule of when a bot is public, what the public sees of it and the
 * counts of its likes and copies. The pages that list, like and copy the bots, and the admin's, are built on it (phase 25).
 */
@Module({
  imports: [AccountsModule, BotImagesModule, LibraryModule],
  controllers: [BotProfileController, PublicBotsController, PublicLibraryController, TagSuggestionsController],
  providers: [
    {
      provide: LIBRARY_COUNTS,
      useFactory: (database: Database) => new PrismaLibraryCounts(database),
      inject: [DATABASE]
    },
    {
      provide: BOTS_LIBRARY,
      useFactory: (
        database: Database,
        counts: PrismaLibraryCounts,
        sources: PublicSources,
        clock: Clock,
        images: BotImages
      ) => new BotsLibrary(new PrismaBotsLibraryStore(database), counts, sources, clock, images),
      inject: [DATABASE, LIBRARY_COUNTS, PUBLIC_SOURCES, CLOCK, BOT_IMAGES]
    },
    {
      provide: LIBRARY_LIST,
      useFactory: (database: Database, counts: PrismaLibraryCounts) =>
        new LibraryList(new PrismaLibraryListStore(database), counts),
      inject: [DATABASE, LIBRARY_COUNTS]
    }
  ],
  exports: [BOTS_LIBRARY, LIBRARY_COUNTS, LIBRARY_LIST]
})
export class BotsLibraryModule {}
