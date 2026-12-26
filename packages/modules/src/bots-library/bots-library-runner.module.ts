import { Global, Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { SNAPSHOT_FOLLOWER } from '../bot-versions/index.js'
import type { Database } from '../database/index.js'
import { LibraryRunnerModule, PUBLIC_SOURCES, type PublicSources } from '../library/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { AutomaticUpdate } from './application/automatic-update.js'
import { PrismaBotsLibraryStore } from './infrastructure/prisma-bots-library-store.js'

/**
 * The runner's part of the bots library (I-203): the update of a public snapshot by itself, which the code that makes an automatic version of a bot asks for
 * after it (the finding of a site, the clearing of a run). It needs no review, so it asks nothing of the plans or the tags (I-211). It is global, as the library and the publishing declare what they ask and the bots library
 * gives it: they never import it.
 */
@Global()
@Module({
  imports: [LibraryRunnerModule],
  providers: [
    {
      provide: SNAPSHOT_FOLLOWER,
      useFactory: (database: Database, sources: PublicSources, clock: Clock) =>
        new AutomaticUpdate(new PrismaBotsLibraryStore(database), sources, clock),
      inject: [DATABASE, PUBLIC_SOURCES, CLOCK]
    }
  ],
  exports: [SNAPSHOT_FOLLOWER]
})
export class BotsLibraryRunnerModule {}
