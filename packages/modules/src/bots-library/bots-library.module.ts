import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { LibraryModule, PUBLIC_SOURCES, type PublicSources } from '../library/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { BOTS_LIBRARY, BotsLibrary } from './application/bots-library.js'
import { LIBRARY_COUNTS } from './application/library-counts.js'
import { LIBRARY_RUNS } from './application/library-runs.js'
import { PrismaBotsLibraryStore } from './infrastructure/prisma-bots-library-store.js'
import { PrismaLibraryCounts } from './infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from './infrastructure/prisma-library-runs.js'
import { BotProfileController, PublicBotsController } from './interfaces/bots-library.controller.js'

/**
 * The bots library (record 0002, task 25.1): a bot's public profile, the one rule of when a bot is public, what the public sees of it and the
 * counts of its likes and copies. The pages that list, like and copy the bots, and the admin's, are built on it (phase 25).
 */
@Module({
  imports: [AccountsModule, LibraryModule],
  controllers: [BotProfileController, PublicBotsController],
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
        runs: PrismaLibraryRuns
      ) => new BotsLibrary(new PrismaBotsLibraryStore(database), counts, sources, clock, runs),
      inject: [DATABASE, LIBRARY_COUNTS, PUBLIC_SOURCES, CLOCK, LIBRARY_RUNS]
    }
  ],
  exports: [BOTS_LIBRARY, LIBRARY_COUNTS, LIBRARY_RUNS]
})
export class BotsLibraryModule {}
